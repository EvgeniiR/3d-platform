import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';
import { canonicalDocument, parseArchive, parseDocument, readDocumentFile, validateDocumentState } from './persist';
import { DEFAULT_PRESENTATION, DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { polygonId, resolvePolygons } from '../model/polygons';
import { emptySketch } from '../model/sketch';
import { resolveScene } from '../model/resolveScene';
import { sectionId } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { defaultParams, TEMPLATES } from '../model/templates';
import { vEq } from '../math/vec3';
import { LIBRARY } from '../tasks/library';

function base() {
  return toDocumentState(createInitialState());
}

/** A minimal document in short form — what people actually write by hand or get from a model. */
function authored(extra: Record<string, unknown> = {}) {
  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'cube', params: { a: '4' } } },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: 'В кубе {figure} с ребром {param:a} найдите угол между {field:l1} и {field:l2}.',
    ...extra,
  };
}

function errorPaths(raw: unknown): string[] {
  const parsed = parseDocument(raw);
  return parsed.ok ? [] : parsed.errors.map((issue) => issue.path);
}

describe('short document form', () => {
  it('builds the vertices from the template, hands out ids by name and assembles the statement from a string', () => {
    const parsed = parseDocument(authored());
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { document } = parsed;
    expect(document.scene.points.map((point) => point.id)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
    expect(document.slots.l1).toEqual(['A', 'C1']);
    expect(document.documentId).not.toBe('');
    expect(document.revision).toBe(1);
    expect(document.statement.mode).toBe('scene');
    // The placeholders became typed references instead of staying text.
    const nodes = document.statement.mode === 'scene' ? document.statement.nodes : [];
    expect(nodes.filter((node) => node.kind === 'reference')).toHaveLength(4);
  });

  it('adds points to the template without rewriting its vertices', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
          segments: [{ a: 'A', b: 'M' }],
        },
        slots: { l1: ['A', 'M'], l2: ['B', 'B1'] },
        statement: 'Точка {point:M} — середина ребра {line:C,C1}.',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.points).toHaveLength(9);
    expect(parsed.document.scene.points.at(-1)).toMatchObject({ id: 'M', role: 'aux' });
    // A segment's id is derived from its ends — there is no need to write it in the document.
    expect(parsed.document.scene.segments[0].id).toBe('s:A|M');
  });

  it('reads the circles of a face and refuses two of a kind', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          circles: [
            { kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'], color: 'red' },
            { kind: 'face-circumcircle', refs: ['A', 'B', 'C', 'D'] },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.circles).toEqual([
      { id: 'c:in:A|B|C|D', kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'], color: 'red' },
      { id: 'c:out:A|B|C|D', kind: 'face-circumcircle', refs: ['A', 'B', 'C', 'D'] },
    ]);

    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            circles: [
              { kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'] },
              { kind: 'face-incircle', refs: ['D', 'C', 'B', 'A'] },
            ],
          },
        }),
      ),
    ).toEqual(['scene.circles[1]']);
  });

  it('reads a section as its cutting plane and keeps the order it was named in', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sections: [{ plane: ['B', 'A', 'C1'], color: 'red', bold: true }],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // The polygon is never stored: only the plane, and the identity derived from it (D-092).
    expect(parsed.document.scene.sections).toEqual([{ id: 'x:A|B|C1', plane: ['B', 'A', 'C1'], color: 'red', bold: true }]);
  });

  it('reads a polyhedron on chosen points, keeps the order it was named in and survives a round trip', () => {
    const doc = (polyhedra: unknown) => authored({ scene: { template: { id: 'cube', params: { a: '4' } }, polyhedra } });
    const parsed = parseDocument(doc([{ refs: ['C1', 'A', 'B', 'D1'], color: 'red', bold: true, hidden: true }]));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.polyhedra).toEqual([
      { id: 'polyhedron-A+B+C1+D1', refs: ['C1', 'A', 'B', 'D1'], color: 'red', bold: true, hidden: true },
    ]);
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.document.scene.polyhedra).toEqual(parsed.document.scene.polyhedra);
    // A document written before the object existed has none.
    const older = parseDocument(authored());
    expect(older.ok && older.document.scene.polyhedra).toEqual([]);
  });

  it('refuses a polyhedron with a wrong derived id, an unknown or repeated point, or a twin', () => {
    const doc = (polyhedra: unknown) => authored({ scene: { template: { id: 'cube', params: { a: '4' } }, polyhedra } });
    expect(errorPaths(doc([{ id: 'polyhedron-A+B+C+X', refs: ['A', 'B', 'C', 'D'] }]))).toEqual(['scene.polyhedra[0].id']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C', 'Z'] }]))).toEqual(['scene.polyhedra[0].refs']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C', 'A'] }]))).toEqual(['scene.polyhedra[0].refs']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C'] }]))).toEqual(['scene.polyhedra[0].refs']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C', 'D1'] }, { refs: ['D1', 'C', 'B', 'A'] }]))).toEqual(['scene.polyhedra[1]']);
    expect(errorPaths(doc(['многогранник']))).toEqual(['scene.polyhedra[0]']);
    expect(errorPaths(doc('нет'))).toEqual(['scene.polyhedra']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C', 'D1'], color: 'нет' }]))).toEqual(['scene.polyhedra[0].color']);
  });

  it('round-trips named cyclic polygons and a teacher step that reveals one', () => {
    const refs = ['C', 'D', 'A', 'B'];
    const id = polygonId(refs);
    const object = { kind: 'polygon', id };
    const scene = {
      template: { id: 'cube', params: { a: '4' } },
      polygons: [{ refs, name: '  Основание  ', color: 'red', bold: true, hidden: true }],
      teacherSolution: { steps: [{ id: 's1', title: 'Reveal', show: [object], appears: [object] }] },
    };
    const parsed = parseDocument(authored({ scene }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const polygon = parsed.document.scene.polygons?.[0];
    expect(polygon).toEqual({ id, ...scene.polygons[0] });
    expect(resolvePolygons(parsed.document.scene, resolveScene(parsed.document.scene))[0].error).toBeUndefined();
    const again = parseDocument(canonicalDocument(parsed.document));
    expect(again.ok && again.document.scene.polygons?.[0]).toEqual(polygon);
    expect(again.ok && again.document.scene.teacherSolution?.steps[0].appears).toEqual([object]);
  });

  it('rejects broken polygon refs and equivalent boundaries but keeps a polygon that becomes geometrically invalid', () => {
    const doc = (polygons: unknown) => authored({ scene: { template: { id: 'cube', params: { a: '4' } }, polygons } });
    expect(errorPaths(doc([{ refs: ['A', 'B', 'Z'] }]))).toEqual(['scene.polygons[0].refs']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'A'] }]))).toEqual(['scene.polygons[0].refs']);
    expect(errorPaths(doc([{ id: 'broken', refs: ['A', 'B', 'C'] }]))).toEqual(['scene.polygons[0].id']);
    expect(errorPaths(doc([{ refs: ['A', 'B', 'C', 'D'] }, { refs: ['D', 'C', 'B', 'A'] }]))).toEqual(['scene.polygons[1]']);
    const parsed = parseDocument(doc([{ refs: ['A', 'B', 'C', 'D1'] }]));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(resolvePolygons(parsed.document.scene, resolveScene(parsed.document.scene))[0].error).toBe('nonplanar');
  });

  it('survives a round trip through the document text', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sections: [
            { plane: ['A', 'B', 'C1'], color: 'blue' },
            { plane: ['A', 'D', 'C1'], hidden: true },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.document.scene.sections).toEqual(parsed.document.scene.sections);
  });

  it('refuses a section whose plane is not three distinct points of the scene', () => {
    const withSections = (sections: unknown[]) =>
      authored({
        scene: { template: { id: 'cube', params: { a: '4' } }, sections },
      });
    expect(errorPaths(withSections([{ plane: ['A', 'B'] }]))).toEqual(['scene.sections[0].plane']);
    expect(errorPaths(withSections([{ plane: ['A', 'B', 'C', 'D'] }]))).toEqual(['scene.sections[0].plane']);
    expect(errorPaths(withSections([{ plane: ['A', 'B', 'A'] }]))).toEqual(['scene.sections[0].plane']);
    expect(errorPaths(withSections([{ plane: ['A', 'B', 'Z'] }]))).toEqual(['scene.sections[0].plane']);
    expect(errorPaths(withSections([{ plane: ['A', 'B', 'C1'] }, { plane: ['C1', 'B', 'A'] }]))).toEqual(['scene.sections[1]']);
    expect(errorPaths(withSections(['сечение']))).toEqual(['scene.sections[0]']);
    expect(
      errorPaths(
        authored({
          scene: { template: { id: 'cube', params: { a: '4' } }, sections: 'нет' },
        }),
      ),
    ).toEqual(['scene.sections']);
  });

  it('keeps what a section cuts, and refuses a target that is nothing', () => {
    const withTarget = (target: unknown) =>
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [
            { name: 'O', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
            { name: 'O1', def: { kind: 'coords', x: '0', y: '0', z: '4' } },
          ],
          bodies: [{ id: 'body-1', kind: 'cylinder', base: 'O', top: 'O1', radius: { kind: 'expr', value: '2' } }],
          sections: [{ plane: ['A', 'B', 'C1'], target }],
        },
      });

    const parsed = parseDocument(withTarget('body-1'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sections[0].target).toBe('body-1');
    // One plane through two bodies makes two objects, and the name tells them apart (D-039).
    expect(parsed.document.scene.sections[0].id).not.toBe(sectionId(['A', 'B', 'C1']));

    // An unknown name is not swallowed silently: the document says where exactly the error is (D-075).
    const broken = parseDocument(withTarget('body-9'));
    expect(broken.ok).toBe(false);
    if (broken.ok) return;
    expect(broken.errors[0].path).toBe('scene.sections[0].target');
    expect(broken.errors[0].message).toContain('body-9');
  });

  it('keeps a moved section and its moved corners through the document text', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [{ name: 'M', def: { kind: 'cross-plane', a: 'A', b: 'B', refs: ['B', 'D', 'A1'], shift: '1/6' } }],
          sections: [{ plane: ['B', 'D', 'A1'], shift: '1/6', color: 'red' }],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // The identity is the plane's, not its position's: a moved section keeps its id (D-039).
    expect(parsed.document.scene.sections).toEqual([{ id: 'x:A1|B|D', plane: ['B', 'D', 'A1'], shift: '1/6', color: 'red' }]);
    expect(parsed.document.scene.points.at(-1)?.def).toEqual({
      kind: 'cross-plane',
      a: 'A',
      b: 'B',
      refs: ['B', 'D', 'A1'],
      shift: '1/6',
    });
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.document.scene.sections).toEqual(parsed.document.scene.sections);
    expect(again.document.scene.points).toEqual(parsed.document.scene.points);
  });

  it('writes a share in one spelling, and 0 as no share at all', () => {
    const withShift = (shift: unknown) =>
      authored({
        scene: { template: { id: 'cube', params: { a: '4' } }, sections: [{ plane: ['B', 'D', 'A1'], shift }] },
      });
    const halved = parseDocument(withShift('8/48'));
    expect(halved.ok && halved.document.scene.sections[0].shift).toBe('1/6');
    const zero = parseDocument(withShift('0'));
    expect(zero.ok && 'shift' in zero.document.scene.sections[0]).toBe(false);
    const absent = parseDocument(withShift(undefined));
    expect(absent.ok && 'shift' in absent.document.scene.sections[0]).toBe(false);
  });

  it('refuses a share that is not a rational number, and says where', () => {
    const withShift = (shift: unknown) =>
      authored({
        scene: { template: { id: 'cube', params: { a: '4' } }, sections: [{ plane: ['B', 'D', 'A1'], shift }] },
      });
    // Nobody types this value — the slider writes exact stops — so a share that is not one
    // is the file's mistake, and a section drawn on some other plane would be a silent
    // change of the mathematics (D-075). The same policy as `target` beside it.
    expect(errorPaths(withShift('√2'))).toEqual(['scene.sections[0].shift']);
    expect(errorPaths(withShift('половина'))).toEqual(['scene.sections[0].shift']);
    expect(errorPaths(withShift(0.5))).toEqual(['scene.sections[0].shift']);
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'M', def: { kind: 'cross-plane', a: 'A', b: 'B', refs: ['B', 'D', 'A1'], shift: 'x' } }],
          },
        }),
      ),
    ).toEqual(['scene.extraPoints[0].def.shift']);
  });

  it('opens a document written before sections existed', () => {
    const older = { ...base(), scene: { ...base().scene, sections: undefined } };
    const parsed = parseDocument(older);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sections).toEqual([]);
  });

  it('reads a round solid and names it by its whole definition', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [
            { name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } },
            { name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '6' } },
          ],
          bodies: [
            { kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'] } },
            { kind: 'cylinder', base: 'O', top: 'S', radius: { kind: 'expr', value: '2,5' } },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.bodies.map((body) => body.id)).toEqual([
      'b:cone:O|S:in(A|B|C|D)',
      // The comma is reduced to the common form at the document boundary, like any expression.
      'b:cylinder:O|S:expr(2.5)',
    ]);
  });

  it('refuses a solid standing on a point that is not there', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            bodies: [{ kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '2' } }],
          },
        }),
      ),
    ).toEqual(['scene.bodies[0].center']);
  });

  it('reads a statement that names a round solid', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [{ name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '2' } }],
          bodies: [{ kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '2' } }],
        },
        statement: 'В куб {figure} вписан {body:b:sphere:O:expr(2)}. Найдите угол между {field:l1} и {field:l2}.',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const nodes = parsed.document.statement.mode === 'scene' ? parsed.document.statement.nodes : [];
    expect(nodes.filter((node) => node.kind === 'reference' && node.reference.kind === 'body')).toHaveLength(1);
  });

  it('validates a body target for a round-solid measurement task', () => {
    const scene = {
      template: { id: 'cube', params: { a: '4' } },
      extraPoints: [{ name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '2' } }],
      bodies: [{ kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '2' } }],
    };
    const bodyId = 'b:sphere:O:expr(2)';
    const parsed = parseDocument(
      authored({
        scene,
        taskKind: 'solid-volume',
        slots: { body: [bodyId] },
        statement: 'Найдите объём {field:body}.',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.slots.body).toEqual([bodyId]);

    // The same field also measures the polyhedron, so `figure` is a valid stored value
    // here exactly as it is for a section. A body that the scene does not contain is not.
    expect(
      errorPaths(
        authored({
          scene,
          taskKind: 'solid-volume',
          slots: { body: ['figure'] },
        }),
      ),
    ).toEqual([]);
    expect(
      errorPaths(
        authored({
          scene,
          taskKind: 'solid-volume',
          slots: { body: ['b:sphere:missing'] },
        }),
      ),
    ).toEqual(['slots.body']);
  });

  it('requires the complete chart coordinates of a curved body surface', () => {
    const scene = {
      template: { id: 'cube', params: { a: '4' } },
      extraPoints: [
        { name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } },
        { name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '6' } },
        { name: 'M', def: { kind: 'on-body', bodyId: 'body-x', surface: 'side', u: '0', v: '0' } },
      ],
      bodies: [{ id: 'body-x', kind: 'cone', base: 'O', apex: 'S', radius: { kind: 'expr', value: '2' } }],
    };
    expect(errorPaths(authored({ scene }))).toEqual(['scene.extraPoints[2].def.chart']);
  });

  it('keeps a statement whose solid is gone, as a remark', () => {
    const parsed = parseDocument(
      authored({
        statement: {
          mode: 'scene',
          nodes: [{ kind: 'reference', reference: { kind: 'body', bodyId: 'b:sphere:O:expr(2)' } }],
        },
      }),
    );
    // A vanished body is a state the platform creates itself: the document must open, and the
    // reference stays a visible error in the editor (D-012).
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings.some((issue) => issue.message.includes('которого нет в сцене'))).toBe(true);
  });

  it('reads the two circle centres of a face', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [
            { name: 'O', def: { kind: 'face-incenter', refs: ['A', 'B', 'C', 'D'] } },
            { name: 'P', def: { kind: 'face-circumcenter', refs: ['A', 'B', 'C', 'D'] } },
          ],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.points.at(-2)?.def).toEqual({ kind: 'face-incenter', refs: ['A', 'B', 'C', 'D'] });
    expect(parsed.document.scene.points.at(-1)?.def).toEqual({ kind: 'face-circumcenter', refs: ['A', 'B', 'C', 'D'] });
  });

  it('still needs a whole face for a circle centre', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'O', def: { kind: 'face-incenter', refs: ['A', 'B'] } }],
          },
        }),
      ),
    ).toEqual(['scene.extraPoints[0].def.refs']);
  });

  it('does not allow points to be defined twice', () => {
    expect(
      errorPaths(
        authored({
          scene: { template: { id: 'cube', params: { a: '4' } }, points: [], extraPoints: [] },
        }),
      ),
    ).toEqual(['scene.extraPoints']);
  });
});

describe('new kinds of points survive writing the document', () => {
  it('reads projections, symmetries, a rim point, and a semantic centre back', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          bodies: [
            { id: 'body-1', kind: 'cylinder', base: 'A', top: 'A1', radius: { kind: 'expr', value: '2' } },
            { id: 'body-2', kind: 'sphere', center: 'C', radius: { kind: 'expr', value: '2' } },
          ],
          extraPoints: [
            { name: 'H', def: { kind: 'foot-plane', point: 'C1', refs: ['A', 'B', 'C', 'D'] } },
            { name: 'K', def: { kind: 'foot-line', point: 'C1', a: 'A', b: 'B' } },
            { name: 'L', def: { kind: 'reflect-point', point: 'C1', center: 'A' } },
            { name: 'M', def: { kind: 'reflect-plane', point: 'C1', refs: ['A', 'B', 'C', 'D'] } },
            { name: 'N', def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: '30,0' } },
            { name: 'P', def: { kind: 'side-angle', bodyId: 'body-1', angle: '30,0', t: '1∕3' } },
            { name: 'Q', def: { kind: 'sphere-angle', bodyId: 'body-2', latitude: '−45,0', longitude: '30,0' } },
            {
              name: 'O',
              def: {
                kind: 'polyhedron-center',
                refs: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
                definition: 'center-of-symmetry',
              },
            },
          ],
        },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));

    const kinds = parsed.document.scene.points.filter((point) => point.role === 'aux').map((point) => point.def.kind);
    expect(kinds).toEqual([
      'foot-plane',
      'foot-line',
      'reflect-point',
      'reflect-plane',
      'rim-angle',
      'side-angle',
      'sphere-angle',
      'polyhedron-center',
    ]);
    expect(parsed.document.scene.points.find((point) => point.name === 'N')?.def).toMatchObject({ kind: 'rim-angle', angle: '30.0' });
    expect(parsed.document.scene.points.find((point) => point.name === 'P')?.def).toMatchObject({
      kind: 'side-angle',
      angle: '30.0',
      t: '1/3',
    });
    expect(parsed.document.scene.points.find((point) => point.name === 'Q')?.def).toMatchObject({
      kind: 'sphere-angle',
      latitude: '-45.0',
      longitude: '30.0',
    });
    // The complete canonical document reads back with all new definitions intact.
    expect(validateDocumentState(canonicalDocument(parsed.document))).not.toBeNull();
  });

  it('rejects an incomplete definition with a path to the field', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'H', def: { kind: 'foot-plane', refs: ['A', 'B', 'C'] } }],
          },
        }),
      ),
    ).toContain('scene.extraPoints[0].def');
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            bodies: [{ id: 'body-1', kind: 'cone', base: 'A', apex: 'A1', radius: { kind: 'expr', value: '2' } }],
            extraPoints: [{ name: 'N', def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'сбоку', angle: '30' } }],
          },
        }),
      ),
    ).toContain('scene.extraPoints[0].def.cap');
  });
});

describe('sphere centres of a polyhedron and a cone', () => {
  const cube = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  const withCone = (extraPoints: unknown[], body: Record<string, unknown> = { id: 'body-1', kind: 'cone', base: 'A', apex: 'A1' }) =>
    authored({
      scene: {
        template: { id: 'cube', params: { a: '4' } },
        bodies: [{ ...body, radius: { kind: 'expr', value: '2' } }],
        extraPoints,
      },
    });

  it('round-trips both kinds', () => {
    const parsed = parseDocument(
      withCone([
        { name: 'M', def: { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: cube } },
        { name: 'N', def: { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: cube } },
        { name: 'P', def: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: 'body-1' } },
      ]),
    );
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
    const defs = parsed.document.scene.points.filter((point) => point.role === 'aux').map((point) => point.def);
    expect(defs).toEqual([
      { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: cube },
      { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: cube },
      { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: 'body-1' },
    ]);
    const again = validateDocumentState(canonicalDocument(parsed.document));
    expect(again?.scene.points.filter((point) => point.role === 'aux').map((point) => point.def)).toEqual(defs);
  });

  it('refuses an unknown sphere, too few points and a body that is not a cone, each at its own path', () => {
    expect(errorPaths(withCone([{ name: 'M', def: { kind: 'polyhedron-sphere-center', sphere: 'around', refs: cube } }]))).toContain(
      'scene.extraPoints[0].def.sphere',
    );
    expect(
      errorPaths(withCone([{ name: 'M', def: { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: ['A', 'B'] } }])),
    ).toContain('scene.extraPoints[0].def.refs');
    const cylinder = { id: 'body-1', kind: 'cylinder', base: 'A', top: 'A1' };
    expect(
      errorPaths(withCone([{ name: 'M', def: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: 'body-1' } }], cylinder)),
    ).toHaveLength(1);
    expect(errorPaths(withCone([{ name: 'M', def: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: 'body-9' } }]))).toHaveLength(
      1,
    );
  });

  it('opens a version 36 document unchanged and refuses the version after the current one', () => {
    const older = parseDocument(authored({ version: 36 }));
    expect(older.ok).toBe(true);
    if (older.ok) expect(older.document.version).toBe(DOCUMENT_VERSION);
    expect(parseDocument(authored({ version: DOCUMENT_VERSION + 1 })).ok).toBe(false);
  });
});

describe('a radius by the distance to a plane', () => {
  const sphere = (radius: Record<string, unknown>) =>
    authored({
      scene: {
        template: { id: 'cube', params: { a: '4' } },
        extraPoints: [{ name: 'M', def: { kind: 'coords', x: '2', y: '2', z: '2' } }],
        bodies: [{ id: 'body-1', kind: 'sphere', center: 'M', radius }],
      },
    });

  it('round-trips and is refused with a path when a point is missing', () => {
    const radius = { kind: 'to-plane', from: 'M', refs: ['A', 'B', 'C', 'D'] };
    const parsed = parseDocument(sphere(radius));
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
    expect(parsed.document.scene.bodies[0].radius).toEqual(radius);
    expect(validateDocumentState(canonicalDocument(parsed.document))?.scene.bodies[0].radius).toEqual(radius);

    expect(errorPaths(sphere({ kind: 'to-plane', from: 'Z', refs: ['A', 'B', 'C'] }))).toContain('scene.bodies[0].radius.from');
    expect(errorPaths(sphere({ kind: 'to-plane', from: 'M', refs: ['A', 'B'] }))).toContain('scene.bodies[0].radius.refs');
    expect(errorPaths(sphere({ kind: 'to-plane', from: 'M', refs: ['A', 'B', 'Z'] }))).toContain('scene.bodies[0].radius.refs');
  });
});

describe('a radius taken from another body', () => {
  const scene = (second: Record<string, unknown>, firstRadius: Record<string, unknown> = { kind: 'expr', value: '2' }) =>
    authored({
      scene: {
        template: { id: 'cube', params: { a: '4' } },
        bodies: [
          { id: 'body-1', kind: 'cylinder', base: 'A', top: 'A1', radius: firstRadius },
          { id: 'body-2', kind: 'cone', base: 'B', apex: 'B1', radius: second },
        ],
      },
    });

  it('round-trips with and without a factor', () => {
    for (const radius of [
      { kind: 'body-radius', bodyId: 'body-1' },
      { kind: 'body-radius', bodyId: 'body-1', factor: '1/2' },
    ]) {
      const parsed = parseDocument(scene(radius));
      if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
      expect(parsed.document.scene.bodies[1].radius).toEqual(radius);
      expect(validateDocumentState(canonicalDocument(parsed.document))?.scene.bodies[1].radius).toEqual(radius);
    }
  });

  it('refuses a missing target, itself, a cycle and a factor that is not positive, each with a path', () => {
    expect(errorPaths(scene({ kind: 'body-radius', bodyId: 'body-9' }))).toEqual(['scene.bodies[1].radius.bodyId']);
    expect(errorPaths(scene({ kind: 'body-radius', bodyId: 'body-2' }))).toEqual(['scene.bodies[1].radius.bodyId']);
    expect(errorPaths(scene({ kind: 'body-radius', bodyId: 'body-1' }, { kind: 'body-radius', bodyId: 'body-2' }))).toEqual([
      'scene.bodies[0].radius.bodyId',
      'scene.bodies[1].radius.bodyId',
    ]);
    expect(errorPaths(scene({ kind: 'body-radius', bodyId: 'body-1', factor: '-1' }))).toEqual(['scene.bodies[1].radius.factor']);
    expect(errorPaths(scene({ kind: 'body-radius', bodyId: 'body-1', factor: 3 }))).toContain('scene.bodies[1].radius.factor');
  });
});

describe('sketch in the document', () => {
  it('migrates a version 13 document through the v14 boundary into v15', () => {
    const older = authored({
      version: 13,
      scene: { template: { id: 'cube', params: { a: '4' } }, sketch: emptySketch() },
    });
    const parsed = parseDocument(older);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.version).toBe(DOCUMENT_VERSION);
  });

  it('migrates a version 12 document with an empty sketch', () => {
    const older = authored({
      version: 12,
      scene: { template: { id: 'cube', params: { a: '4' } } },
    });
    const parsed = parseDocument(older);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.sketch).toEqual(emptySketch());
  });

  it('round-trips a populated sketch through save and load unchanged', () => {
    const sketch = {
      points: [
        { id: 'sk-p-1', name: 'A', x: 1, y: 2 },
        { id: 'sk-p-2', name: 'B', x: -3.5, y: 0 },
        { id: 'sk-p-3', name: 'C', x: 4, y: -1 },
      ],
      lines: [
        {
          id: 'sk-l-1',
          a: 'sk-p-1',
          b: 'sk-p-2',
          dashed: false,
          kind: 'vector',
          equalMarks: 2,
          parallelMarks: 1,
          occludedBy: ['sk-b-1'],
          perpendicularTo: { blobId: 'sk-b-1', at: 'b' },
          caption: '5 см',
          accent: true,
        },
      ],
      blobs: [
        {
          id: 'sk-b-1',
          label: 'α',
          path: [
            [0, 0],
            [4, 0],
            [4, 3],
            [0, 3],
          ] as [number, number][],
          rotation: 18,
        },
      ],
      labels: [{ id: 'sk-t-1', x: 5, y: 5, text: 'AB ∥ CD' }],
      strokes: [
        {
          id: 'sk-s-1',
          path: [
            [0, 0],
            [1, 1.5],
            [2.25, 1],
          ] as [number, number][],
          dashed: true,
          arrow: true,
        },
      ],
      circles: [{ id: 'sk-c-1', cx: 1, cy: -2, rx: 3, ry: 1.25, rotation: 27, style: 'far-dashed' as const, accent: true }],
      angles: [{ id: 'sk-a-1', vertex: 'sk-p-1', a: 'sk-p-2', b: 'sk-p-3', label: '30°', square: false, arcs: 2 }],
      areas: [{ id: 'sk-r-1', points: ['sk-p-1', 'sk-p-2', 'sk-p-3'], style: 'hatch' as const, accent: true }],
    };
    const parsed = parseDocument(
      authored({
        scene: { template: { id: 'cube', params: { a: '4' } }, sketch },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
    expect(parsed.document.scene.sketch).toEqual(sketch);

    const written = JSON.parse(JSON.stringify(canonicalDocument(parsed.document)));
    const again = parseDocument(written);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.document.scene.sketch).toEqual(sketch);
  });

  it('rejects duplicate explicit ids instead of silently renaming referenced objects', () => {
    const base = {
      points: [
        { id: 'p1', name: 'A', x: 0, y: 0 },
        { id: 'p2', name: 'B', x: 2, y: 0 },
        { id: 'p3', name: 'C', x: 0, y: 2 },
      ],
      blobs: [
        {
          id: 'b1',
          label: 'α',
          path: [
            [-1, -1],
            [1, -1],
            [1, 1],
          ],
        },
      ],
      lines: [{ id: 'l1', a: 'p1', b: 'p2', dashed: false, equalMarks: 0, parallelMarks: 0 }],
      labels: [{ id: 't1', x: 0, y: 0, text: 'note' }],
      strokes: [
        {
          id: 's1',
          path: [
            [0, 0],
            [1, 1],
          ],
          dashed: false,
        },
      ],
      circles: [{ id: 'c1', cx: 0, cy: 0, rx: 2, ry: 1, style: 'solid' }],
      angles: [{ id: 'a1', vertex: 'p1', a: 'p2', b: 'p3', square: false, arcs: 1 }],
      areas: [{ id: 'r1', points: ['p1', 'p2', 'p3'], style: 'fill' }],
    };
    const variants = [
      { ...base, points: [...base.points, { id: 'p1', name: 'D', x: 3, y: 3 }] },
      {
        ...base,
        blobs: [
          ...base.blobs,
          {
            id: 'b1',
            label: 'β',
            path: [
              [2, 2],
              [3, 2],
              [3, 3],
            ],
          },
        ],
      },
      { ...base, lines: [...base.lines, { id: 'l1', a: 'p2', b: 'p3', dashed: false, equalMarks: 0, parallelMarks: 0 }] },
      { ...base, labels: [...base.labels, { id: 't1', x: 2, y: 2, text: 'other note' }] },
      {
        ...base,
        strokes: [
          ...base.strokes,
          {
            id: 's1',
            path: [
              [2, 2],
              [3, 3],
            ],
            dashed: true,
          },
        ],
      },
      { ...base, circles: [...base.circles, { id: 'c1', cx: 3, cy: 3, rx: 1, ry: 1, style: 'dashed' }] },
      { ...base, angles: [...base.angles, { id: 'a1', vertex: 'p2', a: 'p1', b: 'p3', square: true, arcs: 1 }] },
      { ...base, areas: [...base.areas, { id: 'r1', points: ['p3', 'p2', 'p1'], style: 'hatch' }] },
    ];
    for (const sketch of variants) {
      const parsed = parseDocument(authored({ scene: { template: { id: 'cube', params: { a: '4' } }, sketch } }));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.scene.sketch).toEqual(emptySketch());
      expect(parsed.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('.id');
    }
  });

  it('reserves later authored ids before allocating omissions in every sketch family', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { name: 'A', x: -2, y: -2 },
              { id: 'sk-p-1', name: 'B', x: 0, y: 0 },
              { id: 'p3', name: 'C', x: 4, y: 0 },
              { id: 'p4', name: 'D', x: 0, y: 4 },
              { id: 'p5', name: 'E', x: 4, y: 4 },
            ],
            blobs: [
              {
                label: 'α',
                path: [
                  [-3, -3],
                  [-1, -3],
                  [-2, -1],
                ],
              },
              {
                id: 'sk-b-1',
                label: 'β',
                path: [
                  [-1, -1],
                  [5, -1],
                  [2, 5],
                ],
              },
            ],
            lines: [
              {
                a: 'sk-p-1',
                b: 'p3',
                dashed: false,
                equalMarks: 0,
                parallelMarks: 0,
                occludedBy: ['sk-b-1'],
                perpendicularTo: { blobId: 'sk-b-1', at: 'a' },
              },
              { id: 'sk-l-1', a: 'p3', b: 'p4', dashed: false, equalMarks: 0, parallelMarks: 0 },
            ],
            labels: [
              { x: -2, y: -2, text: 'first' },
              { id: 'sk-t-1', x: 2, y: 2, text: 'authored' },
            ],
            strokes: [
              {
                path: [
                  [-2, 0],
                  [-1, 1],
                ],
                dashed: false,
              },
              {
                id: 'sk-s-1',
                path: [
                  [2, 0],
                  [3, 1],
                ],
                dashed: true,
              },
            ],
            circles: [
              { cx: -2, cy: 0, rx: 1, ry: 1, style: 'solid' },
              { id: 'sk-c-1', cx: 2, cy: 2, rx: 2, ry: 1, style: 'far-dashed' },
            ],
            angles: [
              { vertex: 'sk-p-1', a: 'p3', b: 'p4', square: false, arcs: 1 },
              { id: 'sk-a-1', vertex: 'p3', a: 'p4', b: 'p5', square: true, arcs: 1 },
            ],
            areas: [
              { points: ['sk-p-1', 'p3', 'p4'], style: 'fill' },
              { id: 'sk-r-1', points: ['p3', 'p4', 'p5'], style: 'hatch' },
            ],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const sketch = parsed.document.scene.sketch;
    expect(sketch.points.map((point) => point.id)).toEqual(['sk-p-1_', 'sk-p-1', 'p3', 'p4', 'p5']);
    expect(sketch.blobs.map((blob) => blob.id)).toEqual(['sk-b-1_', 'sk-b-1']);
    expect(sketch.lines.map((line) => line.id)).toEqual(['sk-l-1_', 'sk-l-1']);
    expect(sketch.labels.map((label) => label.id)).toEqual(['sk-t-1_', 'sk-t-1']);
    expect(sketch.strokes.map((stroke) => stroke.id)).toEqual(['sk-s-1_', 'sk-s-1']);
    expect(sketch.circles.map((circle) => circle.id)).toEqual(['sk-c-1_', 'sk-c-1']);
    expect(sketch.angles.map((angle) => angle.id)).toEqual(['sk-a-1_', 'sk-a-1']);
    expect(sketch.areas.map((area) => area.id)).toEqual(['sk-r-1_', 'sk-r-1']);

    expect(sketch.points.find((point) => point.id === 'sk-p-1')?.name).toBe('B');
    expect(sketch.blobs.find((blob) => blob.id === 'sk-b-1')?.label).toBe('β');
    expect(sketch.lines[0]).toMatchObject({
      a: 'sk-p-1',
      occludedBy: ['sk-b-1'],
      perpendicularTo: { blobId: 'sk-b-1', at: 'a' },
    });
    expect(sketch.angles[0].vertex).toBe('sk-p-1');
    expect(sketch.areas[0].points[0]).toBe('sk-p-1');
  });

  it('allocates omitted sketch ids deterministically and preserves every reference on round-trip', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { name: 'A', x: 0, y: 0 },
              { id: 'sk-p-2', name: 'B', x: 2, y: 0 },
              { name: 'C', x: 0, y: 2 },
            ],
            blobs: [
              {
                label: 'α',
                path: [
                  [-1, -1],
                  [1, -1],
                  [1, 1],
                ],
              },
            ],
            lines: [{ a: 'sk-p-1', b: 'sk-p-2', dashed: false, equalMarks: 0, parallelMarks: 0, occludedBy: ['sk-b-1'] }],
            areas: [{ points: ['sk-p-1', 'sk-p-2', 'sk-p-3'], style: 'hatch' }],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const sketch = parsed.document.scene.sketch;
    expect(sketch.points.map((point) => point.id)).toEqual(['sk-p-1', 'sk-p-2', 'sk-p-3']);
    expect(sketch.blobs[0].id).toBe('sk-b-1');
    expect(sketch.lines[0]).toMatchObject({ id: 'sk-l-1', a: 'sk-p-1', b: 'sk-p-2', occludedBy: ['sk-b-1'] });
    expect(sketch.areas[0]).toMatchObject({ id: 'sk-r-1', points: ['sk-p-1', 'sk-p-2', 'sk-p-3'] });
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.document.scene.sketch).toEqual(sketch);
  });

  it('rejects duplicate canonical line definitions but keeps opposite directed lines distinct', () => {
    const documentWith = (lines: unknown[]) =>
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { id: 'a', name: 'A', x: 0, y: 0 },
              { id: 'b', name: 'B', x: 2, y: 0 },
            ],
            lines,
          },
        },
      });
    const line = (id: string, a: string, b: string, kind?: string) => ({
      id,
      a,
      b,
      ...(kind ? { kind } : {}),
      dashed: false,
      equalMarks: 0,
      parallelMarks: 0,
    });
    for (const lines of [
      [line('one', 'a', 'b'), line('two', 'b', 'a')],
      [line('one', 'a', 'b', 'line'), line('two', 'b', 'a', 'line')],
      [line('one', 'a', 'b', 'ray'), line('two', 'a', 'b', 'ray')],
      [line('one', 'a', 'b', 'vector'), line('two', 'a', 'b', 'vector')],
    ]) {
      const parsed = parseDocument(documentWith(lines));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.document.scene.sketch).toEqual(emptySketch());
    }
    const opposite = parseDocument(documentWith([line('one', 'a', 'b', 'ray'), line('two', 'b', 'a', 'ray')]));
    expect(opposite.ok).toBe(true);
    if (opposite.ok) expect(opposite.document.scene.sketch.lines).toHaveLength(2);
  });

  it('uses a collision-free tuple for authored line ids containing separators', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { id: 'a>b', name: 'A', x: 0, y: 0 },
              { id: 'c', name: 'B', x: 1, y: 0 },
              { id: 'a', name: 'C', x: 0, y: 1 },
              { id: 'b>c', name: 'D', x: 1, y: 1 },
            ],
            lines: [
              { id: 'one', a: 'a>b', b: 'c', kind: 'ray', dashed: false, equalMarks: 0, parallelMarks: 0 },
              { id: 'two', a: 'a', b: 'b>c', kind: 'ray', dashed: false, equalMarks: 0, parallelMarks: 0 },
            ],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.scene.sketch.lines.map((line) => line.id)).toEqual(['one', 'two']);
  });

  it('rejects reversed angle and cyclic/reversed area duplicates by semantic definition', () => {
    const points = [
      { id: 'a', name: 'A', x: 0, y: 0 },
      { id: 'b', name: 'B', x: 2, y: 0 },
      { id: 'c', name: 'C', x: 2, y: 2 },
      { id: 'd', name: 'D', x: 0, y: 2 },
    ];
    const duplicateAngle = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points,
            angles: [
              { id: 'one', vertex: 'a', a: 'b', b: 'd', square: false, arcs: 1 },
              { id: 'two', vertex: 'a', a: 'd', b: 'b', square: true, arcs: 2 },
            ],
          },
        },
      }),
    );
    expect(duplicateAngle.ok).toBe(true);
    if (duplicateAngle.ok) {
      expect(duplicateAngle.document.scene.sketch).toEqual(emptySketch());
      expect(duplicateAngle.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('того же угла');
    }

    for (const boundary of [
      ['b', 'c', 'd', 'a'],
      ['d', 'c', 'b', 'a'],
    ]) {
      const duplicateArea = parseDocument(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            sketch: {
              points,
              areas: [
                { id: 'one', points: ['a', 'b', 'c', 'd'], style: 'fill' },
                { id: 'two', points: boundary, style: 'hatch' },
              ],
            },
          },
        }),
      );
      expect(duplicateArea.ok).toBe(true);
      if (duplicateArea.ok) {
        expect(duplicateArea.document.scene.sketch).toEqual(emptySketch());
        expect(duplicateArea.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('такая область уже есть');
      }
    }
  });

  it('names boundary order when a parsed area crosses itself', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { id: 'a', name: 'A', x: 0, y: 0 },
              { id: 'b', name: 'B', x: 2, y: 0 },
              { id: 'c', name: 'C', x: 0, y: 2 },
              { id: 'd', name: 'D', x: 2, y: 2 },
            ],
            areas: [{ id: 'one', points: ['a', 'b', 'c', 'd'], style: 'fill' }],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sketch).toEqual(emptySketch());
    expect(parsed.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain(
      'точки должны идти подряд по границе области',
    );
  });

  it('normalizes equal-length marks that cannot apply to a ray or infinite line', () => {
    for (const kind of ['ray', 'line'] as const) {
      const parsed = parseDocument(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            sketch: {
              ...emptySketch(),
              points: [
                { id: 'a', name: 'A', x: 0, y: 0 },
                { id: 'b', name: 'B', x: 1, y: 0 },
              ],
              lines: [{ id: 'l', a: 'a', b: 'b', dashed: false, kind, equalMarks: 3, parallelMarks: 0 }],
            },
          },
        }),
      );
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.document.scene.sketch.lines[0].equalMarks).toBe(0);
        expect(parsed.warnings.some((issue) => issue.path === 'scene.sketch.lines[0].equalMarks')).toBe(true);
      }
    }
  });

  // The sketch is illustration (`model/sketch.ts`'s import boundary keeps it off every
  // solver, `StatementReference`, and coordinate export), so nothing outside it can be
  // wrong as a consequence of it being corrupt. D-012 already draws this exact line for a
  // stale `StatementReference`: a `warn`, not an `error`, so the lesson still opens. A
  // corrupt sketch item gets the same treatment — dropped to an empty sketch, reported
  // once — rather than the all-or-nothing refusal the rest of the scene follows.
  it('drops a corrupt sketch to empty with a warning instead of refusing the whole document', () => {
    const withCorruptPoint = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: { points: [{ id: 'sk-p-1', name: 'A', x: 'два', y: 0 }] },
        },
      }),
    );
    expect(withCorruptPoint.ok).toBe(true);
    if (!withCorruptPoint.ok) return;
    expect(withCorruptPoint.document.scene.sketch).toEqual(emptySketch());
    // The figure itself parsed fine and survives untouched.
    expect(withCorruptPoint.document.scene.points).toHaveLength(8);
    expect(withCorruptPoint.warnings.map((issue) => issue.path)).toContain('scene.sketch');
    expect(withCorruptPoint.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('scene.sketch.points[0].x');

    const withDanglingLine = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [{ id: 'sk-p-1', name: 'A', x: 0, y: 0 }],
            lines: [{ id: 'sk-l-1', a: 'sk-p-1', b: 'ghost', dashed: false, equalMarks: 0, parallelMarks: 0 }],
          },
        },
      }),
    );
    expect(withDanglingLine.ok).toBe(true);
    if (!withDanglingLine.ok) return;
    expect(withDanglingLine.document.scene.sketch).toEqual(emptySketch());
    expect(withDanglingLine.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('scene.sketch.lines[0]');

    const withDanglingPlaneRelation = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { id: 'sk-p-1', name: 'A', x: 0, y: 0 },
              { id: 'sk-p-2', name: 'B', x: 2, y: 0 },
            ],
            lines: [
              {
                id: 'sk-l-1',
                a: 'sk-p-1',
                b: 'sk-p-2',
                dashed: false,
                equalMarks: 0,
                parallelMarks: 0,
                occludedBy: ['ghost-plane'],
              },
            ],
          },
        },
      }),
    );
    expect(withDanglingPlaneRelation.ok).toBe(true);
    if (!withDanglingPlaneRelation.ok) return;
    expect(withDanglingPlaneRelation.document.scene.sketch).toEqual(emptySketch());

    const withBrokenBlob = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            blobs: [
              {
                id: 'sk-b-1',
                label: 'α',
                path: [
                  [0, 0],
                  [1, 1],
                ],
              },
            ],
          },
        },
      }),
    );
    expect(withBrokenBlob.ok).toBe(true);
    if (!withBrokenBlob.ok) return;
    expect(withBrokenBlob.document.scene.sketch).toEqual(emptySketch());
    expect(withBrokenBlob.warnings.find((issue) => issue.path === 'scene.sketch')?.message).toContain('scene.sketch.blobs[0].path');
  });

  it('keeps sketch normalization warnings alongside the single recovery warning', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          sketch: {
            points: [
              { id: 'a', name: 'A', x: 0, y: 0 },
              { id: 'b', name: 'B', x: 1, y: 0 },
            ],
            lines: [{ a: 'a', b: 'b', kind: 'ray', dashed: false, equalMarks: 1, parallelMarks: 0 }],
            labels: [{ text: 'Authored note', x: 'invalid', y: 0 }],
            circles: [{ cx: 0, cy: 0, rx: -1, ry: 1, style: 'solid' }],
          },
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sketch).toEqual(emptySketch());
    expect(parsed.document.scene.points).toHaveLength(8);
    expect(parsed.warnings.filter((issue) => issue.path.startsWith('scene.sketch')).map((issue) => issue.path)).toEqual([
      'scene.sketch.lines[0].equalMarks',
      'scene.sketch',
    ]);
    const recovery = parsed.warnings.find((issue) => issue.path === 'scene.sketch');
    expect(recovery?.message).toContain('scene.sketch.labels[0].x');
    expect(recovery?.message).toContain('scene.sketch.circles[0]');
  });

  // The document itself still refuses to open when the corruption is not in the sketch —
  // the sketch's own recovery must not spill into general leniency for the rest of the
  // scene, which other objects' identity and references still depend on.
  it('still refuses a document whose corruption sits outside the sketch', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            segments: [{ a: 'A', b: 'ghost' }],
            sketch: { points: [{ id: 'sk-p-1', name: 'A', x: 0, y: 0 }] },
          },
        }),
      ),
    ).toContain('scene.segments[0]');
  });

  // Isolation: a sketch is illustration, not the task's data (see model/sketch.test.ts
  // for the solver/coordinate-export side of the same boundary). A reference into it must
  // be as impossible as any other unknown reference kind, not merely unused by the app.
  it('never accepts a statement reference into the sketch', () => {
    expect(
      errorPaths(
        authored({
          statement: {
            mode: 'scene',
            nodes: [{ kind: 'reference', reference: { kind: 'sketch', sketchId: 'sk-p-1' } }],
          },
        }),
      ),
    ).toContain('statement.nodes[0].reference.kind');
  });
});

describe('hidden constructions in the document', () => {
  /** A work in the earlier format has no field, which means everything is visible (D-055). */
  it('a document without the field is read, and nothing is hidden', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
          segments: [{ a: 'A', b: 'M' }],
        },
        slots: { l1: ['A', 'M'], l2: ['B', 'B1'] },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
    expect(parsed.document.scene.points.some((point) => point.hidden)).toBe(false);
    expect(parsed.document.scene.segments.some((segment) => segment.hidden)).toBe(false);
  });

  it('the hiddenness of a point, segment, circle and body survives the «saved → opened» round trip', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          bodies: [
            {
              kind: 'cylinder',
              base: 'A',
              top: 'A1',
              radius: { kind: 'expr', value: '2' },
              hidden: true,
            },
          ],
          circles: [{ kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'], hidden: true }],
          extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' }, hidden: true }],
          segments: [{ a: 'A', b: 'M', hidden: true }],
        },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));

    const written = JSON.parse(JSON.stringify(canonicalDocument(parsed.document)));
    const again = parseDocument(written);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const scene = again.document.scene;
    expect(scene.points.find((point) => point.name === 'M')?.hidden).toBe(true);
    expect(scene.segments[0].hidden).toBe(true);
    expect(scene.circles[0].hidden).toBe(true);
    expect(scene.bodies[0].hidden).toBe(true);
    // The vertices stay visible: there is nothing to hide them with.
    expect(scene.points.filter((point) => point.role === 'vertex').every((point) => point.hidden === undefined)).toBe(true);
  });

  it('a polyhedron vertex cannot be hidden, and the document says so with a path to the field', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'M', def: { kind: 'coords', x: '1', y: '1', z: '1' }, hidden: true }],
          },
        }),
      ),
    ).toContain('scene.extraPoints[0].hidden');
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' }, hidden: false }],
          },
        }),
      ),
    ).toContain('scene.extraPoints[0].hidden');
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' }, hidden: 'да' }],
          },
        }),
      ),
    ).toContain('scene.extraPoints[0].hidden');
  });

  it('migrates a version 10 document with every construction visible', () => {
    const older = authored({
      version: 10,
      scene: {
        template: { id: 'cube', params: { a: '4' } },
        extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
        segments: [{ a: 'A', b: 'M' }],
      },
    });
    const parsed = parseDocument(older);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points.every((point) => point.hidden === undefined)).toBe(true);
    expect(parsed.document.scene.segments.every((segment) => segment.hidden === undefined)).toBe(true);
  });

  it('opens a version 11 document whose surface points use chart records', () => {
    // Angle definitions extend rather than replace `on-body`; an older lesson keeps every
    // chart point exactly where it was placed.
    const older = authored({
      version: 11,
      taskKind: 'solid-volume',
      slots: { body: ['body-1'] },
      statement: 'Найдите объём цилиндра.',
      scene: {
        template: { id: 'cylinder', params: { r: '2', h: '5' } },
        bodies: [{ id: 'body-1', kind: 'cylinder', base: 'O', top: 'O1', radius: { kind: 'expr', value: '2' } }],
        extraPoints: [
          { name: 'M', def: { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: '1/4', v: '0', t: '1/2' } },
        ],
      },
    });
    const parsed = parseDocument(older);
    if (!parsed.ok) throw new Error(parsed.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; '));
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points.at(-1)!.def).toMatchObject({ kind: 'on-body', u: '1/4', t: '1/2' });
  });

  it('requires an angle point to use a compatible solid', () => {
    const wrong = authored({
      taskKind: 'solid-volume',
      slots: { body: ['body-1'] },
      statement: 'Найдите объём шара.',
      scene: {
        template: { id: 'sphere', params: { r: '3' } },
        bodies: [{ id: 'body-1', kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '3' } }],
        extraPoints: [{ name: 'M', def: { kind: 'side-angle', bodyId: 'body-1', angle: '30', t: '1/3' } }],
      },
    });
    expect(errorPaths(wrong).join(' ')).toContain('scene → M');
  });
});

describe('the task kinds that measure and compare segments and lines', () => {
  it.each([
    ['segment-length', { segment: ['A', 'C1'] }],
    ['segment-ratio', { s1: ['A', 'C1'], s2: ['A', 'C'] }],
    ['lines-position', { l1: ['A', 'C1'], l2: ['B', 'D1'] }],
    ['prove-lines-parallel', { l1: ['A', 'B'], l2: ['D', 'C'] }],
    ['prove-line-plane-parallel', { line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] }],
    ['prove-line-plane-parallel', { line: ['A', 'A1'], plane: { refs: ['B', 'C', 'A1', 'D'], form: 'parallel-line' } }],
    ['prove-planes-parallel', { plane1: ['A', 'B', 'C'], plane2: { refs: ['A1', 'A', 'B', 'C'], form: 'parallel-plane' } }],
    ['prove-lines-skew', { l1: ['A', 'B'], l2: ['C', 'C1'] }],
    ['prove-segments-concurrent', { s1: ['A', 'C1'], s2: ['B', 'D1'], s3: ['C', 'A1'] }],
    ['segment-plane-ratio', { plane: ['A1', 'D', 'C1'], from: ['B'], to: ['D1'] }],
    ['segment-plane-length', { plane: ['A1', 'D', 'C1'], from: ['B'], to: ['B1'] }],
  ])('round-trips a document of the kind %s with its fields', (taskKind, slots) => {
    const parsed = parseDocument(authored({ taskKind, slots, statement: undefined }));
    expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.taskKind).toBe(taskKind);
    expect(parsed.document.slots).toEqual(slots);
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.document.taskKind).toBe(taskKind);
    expect(again.document.slots).toEqual(slots);
  });

  it('refuses a field the kind does not have, and a plane object in a point field', () => {
    expect(errorPaths(authored({ taskKind: 'segment-length', slots: { l1: ['A', 'C1'] } })).length).toBeGreaterThan(0);
    expect(
      errorPaths(
        authored({
          taskKind: 'segment-length',
          slots: { segment: { refs: ['A', 'B', 'C', 'D'], form: 'parallel-line' } },
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the section-kind task', () => {
  it('round-trips with three points and with a plane given by parallelism, and refuses a plane object elsewhere', () => {
    for (const plane of [['B', 'D', 'A1'], { refs: ['A', 'B', 'C1', 'D'], form: 'parallel-line' }]) {
      const parsed = parseDocument(authored({ taskKind: 'section-kind', slots: { plane }, statement: undefined }));
      expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.taskKind).toBe('section-kind');
      const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
    }
    expect(
      errorPaths(
        authored({
          taskKind: 'plane-equation',
          slots: { plane: { refs: ['A', 'B', 'C1', 'D'], form: 'parallel-line' } },
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the construct-section task', () => {
  it('round-trips with three points and with a plane given by parallelism', () => {
    for (const plane of [['B', 'D', 'A1'], { refs: ['A', 'B', 'C1', 'D'], form: 'parallel-line' }]) {
      const parsed = parseDocument(authored({ taskKind: 'construct-section', slots: { plane }, statement: undefined }));
      expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.taskKind).toBe('construct-section');
      const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
    }
  });
});

describe('the construct-parallel-sections task', () => {
  it('round-trips two lines and refuses a plane object in a line field', () => {
    const parsed = parseDocument(
      authored({ taskKind: 'construct-parallel-sections', slots: { l1: ['A', 'C'], l2: ['B', 'C1'] }, statement: undefined }),
    );
    expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
    if (!parsed.ok) return;
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
    expect(
      errorPaths(
        authored({
          taskKind: 'construct-parallel-sections',
          slots: { l1: { refs: ['A', 'B', 'C1', 'D'], form: 'parallel-line' }, l2: ['B', 'C1'] },
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});

describe('the construct-parallel-line and construct-projection tasks', () => {
  it('round-trips a point and a line', () => {
    const parsed = parseDocument(
      authored({ taskKind: 'construct-parallel-line', slots: { point: ['A'], line: ['B', 'C1'] }, statement: undefined }),
    );
    expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
    if (!parsed.ok) return;
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
  });

  it('round-trips a projection onto three points and onto a plane given by parallelism', () => {
    for (const plane of [['B', 'C', 'C1'], { refs: ['A', 'B', 'C1', 'D'], form: 'parallel-line' }]) {
      const parsed = parseDocument(
        authored({ taskKind: 'construct-projection', slots: { point: ['A1'], direction: ['A', 'B'], plane }, statement: undefined }),
      );
      expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
      if (!parsed.ok) continue;
      const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
    }
  });
});

describe('the plane field of the plane-and-segment kinds', () => {
  const parallel = { refs: ['A', 'C1', 'B', 'D1'], form: 'parallel-line' };

  it.each(['segment-plane-ratio', 'segment-plane-length'])(
    'accepts a plane given by parallelism in the plane field of %s and keeps it',
    (taskKind) => {
      const slots = { plane: parallel, from: ['B'], to: ['C'] };
      const parsed = parseDocument(authored({ taskKind, slots, statement: undefined }));
      expect(parsed.ok, parsed.ok ? '' : JSON.stringify(parsed.errors)).toBe(true);
      if (!parsed.ok) return;
      expect(parsed.document.slots.plane).toEqual(parallel);
      const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      expect(again.ok && again.document.slots).toEqual(parsed.document.slots);
    },
  );

  it('refuses the same object in a field that holds points, and a point field with two points', () => {
    expect(errorPaths(authored({ taskKind: 'lines-position', slots: { l1: parallel, l2: ['B', 'D1'] } })).length).toBeGreaterThan(0);
    expect(
      errorPaths(authored({ taskKind: 'segment-plane-ratio', slots: { plane: ['A1', 'D', 'C1'], from: ['B', 'C'], to: ['D1'] } })),
    ).toEqual(['slots.from']);
  });
});

describe('strict task validation', () => {
  it('does not silently substitute an unknown task type', () => {
    expect(errorPaths(authored({ taskKind: 'circle-area' }))).toEqual(['taskKind']);
  });

  it('catches duplicate point identifiers', () => {
    const document = base();
    const points = [...document.scene.points, { ...document.scene.points[0], name: 'Z' }];
    expect(errorPaths({ ...document, scene: { ...document.scene, points } })[0]).toContain('points[8].id');
  });

  it('catches a definition reference to a nonexistent point', () => {
    const document = base();
    const points = [...document.scene.points, { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'нет-такой' } }];
    expect(errorPaths({ ...document, scene: { ...document.scene, points } })).toHaveLength(1);
  });

  it('catches a segment on a nonexistent point and an edge passed off as a construction', () => {
    expect(
      errorPaths(
        authored({
          scene: { template: { id: 'cube', params: { a: '4' } }, segments: [{ a: 'A', b: 'Q' }] },
        }),
      ),
    ).toHaveLength(1);
    expect(
      errorPaths(
        authored({
          scene: { template: { id: 'cube', params: { a: '4' } }, segments: [{ a: 'A', b: 'B', kind: 'edge' }] },
        }),
      ),
    ).toEqual(['scene.segments[0].kind']);
  });

  it('catches an overfull and a foreign task field', () => {
    expect(errorPaths(authored({ slots: { l1: ['A', 'B', 'C'], l2: ['B', 'D'] } }))).toEqual(['slots.l1']);
    expect(errorPaths(authored({ slots: { plane: ['A', 'B', 'C'] } }))).toEqual(['slots.plane']);
    expect(errorPaths(authored({ slots: { l1: ['A', 'нет'] } }))).toEqual(['slots.l1']);
  });

  it('catches a degenerate face', () => {
    const document = base();
    const faces = [[document.scene.points[0].id, document.scene.points[1].id]];
    expect(errorPaths({ ...document, scene: { ...document.scene, faces } })).toEqual(['scene.faces[0]']);
  });
  /**
   * Faces of the earlier format define nothing: the figure is built from the vertices. A file
   * with them is read and the field simply disappears — rejecting someone's task because of it
   * would mean losing it entirely.
   */
  it('faces from a file are not saved back and parsing stays silent', () => {
    const document = base();
    const ids = document.scene.points.map((point) => point.id);
    const faces = [[ids[0], ids[1], ids[2], ids[3]]];

    const parsed = parseDocument({ ...document, scene: { ...document.scene, faces } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // Parsing happens both on the server and when reading storage: there is nobody there to
    // reconcile faces with the hull and no reason to — the warning lives on file import.
    expect(parsed.warnings).toEqual([]);
    expect('faces' in parsed.document.scene).toBe(false);
  });

  /**
   * The platform creates an unfinished expression itself: the field is highlighted in red while
   * the teacher is finishing it. Rejecting such a document would mean losing a draft on reload.
   */
  it('an unfinished expression is a warning, not a loss of work', () => {
    const document = base();
    const points = document.scene.points.map((point, index) =>
      index === 0 ? { ...point, def: { kind: 'coords', x: '2+', y: '0', z: '0' } } : point,
    );
    const parsed = parseDocument({ ...document, scene: { ...document.scene, points } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings.map((issue) => issue.path)).toEqual(['scene.points[0].def.x']);
    expect(parsed.document.scene.points[0].def).toMatchObject({ x: '2+' });
  });

  it('rejects a document of another version as a whole', () => {
    expect(validateDocumentState({ ...base(), version: 4 })).toBeNull();
  });

  it('opens a version 6 document by migrating it, circles and all', () => {
    // v6 knew a scene without circles. Such a document is saved with a live user,
    // and "the format has grown" is no reason to stop opening it.
    const older = { ...base(), version: 6, scene: { ...base().scene, circles: undefined } };
    const parsed = parseDocument(older);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.circles).toEqual([]);
  });
});

describe('file import', () => {
  function file(value: unknown): File {
    return new File([JSON.stringify(value)], 'scene.json', { type: 'application/json' });
  }

  it('faces that diverge from the hull become a warning', async () => {
    const document = base();
    const ids = document.scene.points.map((point) => point.id);
    const faces = [[ids[0], ids[1], ids[2], ids[3]]];

    const imported = await readDocumentFile(file({ ...document, scene: { ...document.scene, faces } }));
    expect(imported.kind).toBe('document');
    expect(imported.warnings.map((issue) => issue.path)).toEqual(['scene.faces']);
    expect(imported.warnings[0].message).toContain('не совпадают');
  });

  it('faces that match the hull pass silently', async () => {
    const document = base();
    const faces = [
      ['A', 'B', 'B1', 'A1'],
      ['B', 'C', 'C1', 'B1'],
      ['C', 'D', 'D1', 'C1'],
      ['D', 'A', 'A1', 'D1'],
      ['A', 'B', 'C', 'D'],
      ['A1', 'B1', 'C1', 'D1'],
    ];
    const imported = await readDocumentFile(file({ ...document, scene: { ...document.scene, faces } }));
    expect(imported.warnings).toEqual([]);
  });

  it('a file without faces is read as before', async () => {
    const imported = await readDocumentFile(file(base()));
    expect(imported.kind).toBe('document');
    expect(imported.warnings).toEqual([]);
  });
});

describe('language-independent writing', () => {
  it('reduces a comma and a Russian function name to the common form', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          extraPoints: [{ name: 'M', def: { kind: 'coords', x: '2,5', y: 'корень(3)', z: '−1' } }],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.points.at(-1)?.def).toMatchObject({ x: '2.5', y: 'sqrt(3)', z: '-1' });
  });

  it('the default title does not get into the document', () => {
    expect(base().scene.title).toBe('');
  });
});

describe('quantity and the result contract', () => {
  it('reads the three kinds of quantity and rejects a foreign unit', () => {
    expect(parseDocument(authored()).ok && validateDocumentState(authored())?.scale).toEqual({ kind: 'plain' });
    expect(validateDocumentState(authored({ scale: { kind: 'symbol' } }))?.scale).toEqual({ kind: 'symbol', symbol: 'a' });
    expect(validateDocumentState(authored({ scale: { kind: 'unit', unit: 'cm' } }))?.scale).toEqual({ kind: 'unit', unit: 'cm' });
    expect(errorPaths(authored({ scale: { kind: 'unit', unit: 'см' } }))).toEqual(['scale.unit']);
  });

  it('does not carry the taskbook oracle and answer visibility into the document', () => {
    const document = validateDocumentState(authored({ expected: '\\varphi = 90^\\circ' }));
    expect(document).not.toBeNull();
    expect(document).not.toHaveProperty('expected');
    expect(document?.presentation).not.toHaveProperty('answerHidden');
    expect(JSON.stringify(base())).not.toContain('expected');
    expect(JSON.stringify(base())).not.toContain('answerHidden');
  });
});

describe('presentation setup', () => {
  it('corrupted presentation fields are replaced by defaults, and the task stays', () => {
    const parsed = parseDocument({
      ...base(),
      presentation: {
        centerView: 'галерея',
        withFigure: 'да',
        projectionBase: { kind: 'face', ids: ['A', 'A'] },
        flags: { coords: 'нет', grid: false },
      },
    });

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.centerView).toBe('figure');
    expect(parsed.document.presentation.withFigure).toBe(true);
    expect(parsed.document.presentation.projectionBase).toBeNull();
    expect(parsed.document.presentation.flags.coords).toBe(false);
    expect(parsed.document.presentation.flags.grid).toBe(false);
    // Each repair is reported — it is no reason to lose the task, but no reason to stay silent
    // either.
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('a document without a presentation block is read with the defaults', () => {
    const { presentation: _presentation, ...withoutPresentation } = base();
    expect(validateDocumentState(withoutPresentation)?.presentation).toEqual(DEFAULT_PRESENTATION);
  });

  it('the drawing size survives saving and opening', () => {
    const prepared = { ...base(), presentation: { ...DEFAULT_PRESENTATION, labelScale: 'huge' as const } };
    const written = JSON.parse(JSON.stringify(canonicalDocument(prepared)));
    expect(written.presentation.labelScale).toBe('huge');
    const parsed = parseDocument(written);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.presentation.labelScale).toBe('huge');
  });

  it('an absent drawing size means the ordinary one', () => {
    const { labelScale: _labelScale, ...presentation } = base().presentation;
    const parsed = parseDocument({ ...base(), presentation });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.labelScale).toBe('normal');
    expect(parsed.warnings.map((issue) => issue.path)).not.toContain('presentation.labelScale');
  });

  it('an unfamiliar drawing size is named with a path, and the task opens at the ordinary size', () => {
    const parsed = parseDocument({
      ...base(),
      presentation: { ...base().presentation, labelScale: 'гигантский' },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.labelScale).toBe('normal');
    expect(parsed.warnings.map((issue) => issue.path)).toContain('presentation.labelScale');
  });

  it('keeps the projection of the 3D scene through saving and opening', () => {
    const prepared = { ...base(), presentation: { ...DEFAULT_PRESENTATION, projection: 'parallel' as const } };
    const written = JSON.parse(JSON.stringify(canonicalDocument(prepared)));
    expect(written.presentation.projection).toBe('parallel');
    const parsed = parseDocument(written);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.presentation.projection).toBe('parallel');
  });

  it('an absent projection reads as perspective without a warning', () => {
    const { projection: _projection, ...presentation } = base().presentation;
    const parsed = parseDocument({ ...base(), presentation });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.projection).toBe('perspective');
    expect(parsed.warnings.map((issue) => issue.path)).not.toContain('presentation.projection');
  });

  it('an unknown projection code warns at its path and opens as perspective', () => {
    const parsed = parseDocument({
      ...base(),
      presentation: { ...base().presentation, projection: 'oblique' },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.projection).toBe('perspective');
    expect(parsed.warnings.map((issue) => issue.path)).toContain('presentation.projection');
  });

  it('keeps the way steps open through saving and opening', () => {
    const prepared = { ...base(), presentation: { ...DEFAULT_PRESENTATION, stepReveal: 'question' as const } };
    const written = JSON.parse(JSON.stringify(canonicalDocument(prepared)));
    expect(written.presentation.stepReveal).toBe('question');
    const parsed = parseDocument(written);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.presentation.stepReveal).toBe('question');
  });

  it('opens steps at once for a document that does not say otherwise', () => {
    const { stepReveal: _stepReveal, ...presentation } = base().presentation;
    const parsed = parseDocument({ ...base(), presentation });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.stepReveal).toBe('full');
    expect(parsed.warnings.map((issue) => issue.path)).not.toContain('presentation.stepReveal');
  });

  it('names an unknown way of opening steps by its path and opens the task with steps at once', () => {
    const parsed = parseDocument({ ...base(), presentation: { ...base().presentation, stepReveal: 'по одной формуле' } });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.presentation.stepReveal).toBe('full');
    expect(parsed.warnings.map((issue) => issue.path)).toContain('presentation.stepReveal');
  });

  /**
   * The edge's own presentation: a line continued past the hull's vertices, or read as a
   * vector towards one of them. Neither turns the edge into a construction (D-030) — both
   * are stored beside the colour and the thickness that were already there.
   */
  it('an edge continuation and its arrow survive saving and opening', () => {
    const prepared = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          edgeStyles: [
            { key: 'A|B', extend: true, color: 'red' },
            { key: 'B|C', arrowTo: 'B', bold: true },
          ],
        },
      }),
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.document.scene.edgeStyles).toEqual([
      { key: 'A|B', color: 'red', extend: true },
      { key: 'B|C', bold: true, arrowTo: 'B' },
    ]);

    const written = JSON.parse(JSON.stringify(canonicalDocument(prepared.document)));
    const again = parseDocument(written);
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.document.scene.edgeStyles).toEqual(prepared.document.scene.edgeStyles);
  });

  it('an edge arrow must stand at its end', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            edgeStyles: [{ key: 'A|B', arrowTo: 'C' }],
          },
        }),
      ),
    ).toEqual(['scene.edgeStyles[0].arrowTo']);
  });

  it('a vector along an edge does not continue past its end', () => {
    expect(
      errorPaths(
        authored({
          scene: {
            template: { id: 'cube', params: { a: '4' } },
            edgeStyles: [{ key: 'A|B', extend: true, arrowTo: 'B' }],
          },
        }),
      ),
    ).toEqual(['scene.edgeStyles[0]']);
  });

  it('an edge style without the new fields is read as before', () => {
    const parsed = parseDocument(
      authored({
        scene: {
          template: { id: 'cube', params: { a: '4' } },
          edgeStyles: [{ key: 'A|B', bold: true }],
        },
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.edgeStyles).toEqual([{ key: 'A|B', bold: true }]);
  });

  it('a version 17 document opens with version 18 and stays itself', () => {
    const current = base();
    const { labelScale: _labelScale, stepReveal: _stepReveal, ...presentation } = current.presentation;
    const parsed = parseDocument({ ...current, version: 17, presentation });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document).toEqual({ ...current, version: DOCUMENT_VERSION });
  });
});

describe('statement', () => {
  it('a reference to a deleted point is read with a warning and stays for repair', () => {
    const parsed = parseDocument({
      ...base(),
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [
          { id: 'text', kind: 'text', text: 'Точка ' },
          { id: 'point', kind: 'reference', reference: { kind: 'point', pointId: 'deleted' } },
        ],
      },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings).toHaveLength(1);
    const nodes = parsed.document.statement.mode === 'scene' ? parsed.document.statement.nodes : [];
    expect(nodes).toHaveLength(2);
  });

  it('an unknown reference kind is an error', () => {
    expect(
      validateDocumentState({
        ...base(),
        statement: { mode: 'scene', edited: true, nodes: [{ id: 'x', kind: 'reference', reference: { kind: 'unknown' } }] },
      }),
    ).toBeNull();
  });
});

it('migrates version 42 lessons without rewriting their geometry', () => {
  const before = parseDocument(authored({ version: 42 }));
  const current = parseDocument(authored());
  if (!before.ok || !current.ok) throw new Error('Expected both lesson versions to open');
  expect(before.document.version).toBe(DOCUMENT_VERSION);
  expect(before.document.scene).toEqual(current.document.scene);
});

describe('archive', () => {
  it('is read without the draft key', () => {
    const parsed = parseArchive({
      format: 'stereometry-archive',
      version: 1,
      exportedAt: new Date().toISOString(),
      scenes: [],
    });
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.archive.draft).toBeNull();
  });

  it('reports which archived record is unreadable and keeps that record', () => {
    const parsed = parseArchive({
      format: 'stereometry-archive',
      version: 1,
      exportedAt: new Date().toISOString(),
      scenes: [
        {
          envelope: 'stereometry-envelope',
          version: 1,
          createdAt: 'x',
          updatedAt: 'x',
          payload: { format: DOCUMENT_FORMAT, version: DOCUMENT_VERSION },
        },
      ],
    });
    expect(parsed.ok && parsed.warnings[0].path).toContain('scenes[0].payload');
    expect(parsed.ok && parsed.archive.unreadable[0].payload).toMatchObject({ createdAt: 'x' });
  });
});

/**
 * v19: a plane given by parallelism (D-097), in a section and in a point definition. Every
 * form survives the document text exactly, every malformed record is refused at its path,
 * and every document v18 wrote opens unchanged — scene, section ids and all.
 */
describe('a plane given by parallelism in the document', () => {
  const pyramid = (sections: unknown[], extraPoints: unknown[] = []) =>
    authored({
      slots: { l1: ['A', 'C'], l2: ['B', 'S'] },
      scene: {
        template: { id: 'pyramid', params: { n: '3', a: '6', h: '4' } },
        extraPoints: [
          { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'S' } },
          { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'S' } },
          ...extraPoints,
        ],
        sections,
      },
    });
  const forms = [
    { plane: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
    { plane: ['K', 'S', 'C', 'A', 'B'], form: 'parallel-lines' },
    { plane: ['K', 'A', 'B', 'C'], form: 'parallel-plane', shift: '1/8', color: 'red' },
  ];

  it('round-trips every form of a section and of a point definition', () => {
    const parsed = parseDocument(
      pyramid(forms, [
        { name: 'P', def: { kind: 'cross-plane', a: 'A', b: 'C', refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } },
        { name: 'Q', def: { kind: 'foot-plane', point: 'S', refs: ['K', 'S', 'C', 'A', 'B'], form: 'parallel-lines' } },
        { name: 'R', def: { kind: 'reflect-plane', point: 'S', refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane' } },
        { name: 'T', def: { kind: 'cross-plane', a: 'S', b: 'C', refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane', shift: '1/8' } },
      ]),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.sections).toEqual([
      { id: 'x:parallel-line:K|L//C|S', plane: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
      { id: 'x:parallel-lines:K//A|B&C|S', plane: ['K', 'S', 'C', 'A', 'B'], form: 'parallel-lines' },
      { id: 'x:parallel-plane:K//A|B|C', plane: ['K', 'A', 'B', 'C'], form: 'parallel-plane', shift: '1/8', color: 'red' },
    ]);
    expect(parsed.document.scene.points.slice(-4).map((point) => point.def)).toEqual([
      { kind: 'cross-plane', a: 'A', b: 'C', refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
      { kind: 'foot-plane', point: 'S', refs: ['K', 'S', 'C', 'A', 'B'], form: 'parallel-lines' },
      { kind: 'reflect-plane', point: 'S', refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane' },
      { kind: 'cross-plane', a: 'S', b: 'C', refs: ['K', 'A', 'B', 'C'], form: 'parallel-plane', shift: '1/8' },
    ]);
    const text = JSON.stringify(canonicalDocument(parsed.document));
    const again = parseDocument(JSON.parse(text));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(JSON.stringify(canonicalDocument(again.document))).toBe(text);
  });

  it('refuses each malformed plane at its own path', () => {
    const section = (item: Record<string, unknown>) => errorPaths(pyramid([item]));
    expect(section({ plane: ['K', 'L', 'S', 'C'], form: 'parallel' })).toEqual(['scene.sections[0].form']);
    expect(section({ plane: ['K', 'L', 'S'], form: 'parallel-line' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'L', 'S', 'C', 'A'], form: 'parallel-line' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'K', 'S', 'C'], form: 'parallel-line' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'S', 'C', 'C', 'S'], form: 'parallel-lines' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'A', 'B'], form: 'parallel-plane' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'A', 'B', 'K'], form: 'parallel-plane' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: ['K', 'L', 'S', 'Z'], form: 'parallel-line' })).toEqual(['scene.sections[0].plane']);
    expect(section({ plane: 'KLSC', form: 'parallel-line' })).toEqual(['scene.sections[0].plane']);
    // Without a form a section is still exactly three points.
    expect(section({ plane: ['K', 'L', 'S', 'C'] })).toEqual(['scene.sections[0].plane']);
    // The same construction twice is one object, however it is spelt (D-039).
    expect(
      errorPaths(
        pyramid([
          { plane: ['K', 'L', 'S', 'C'], form: 'parallel-line' },
          { plane: ['L', 'K', 'C', 'S'], form: 'parallel-line' },
        ]),
      ),
    ).toEqual(['scene.sections[1]']);

    const point = (def: Record<string, unknown>) => errorPaths(pyramid([], [{ name: 'P', def }]));
    expect(point({ kind: 'cross-plane', a: 'A', b: 'C', refs: ['K', 'L', 'S', 'C'], form: 'nonsense' })).toEqual([
      'scene.extraPoints[2].def.form',
    ]);
    expect(point({ kind: 'foot-plane', point: 'S', refs: ['K', 'L', 'S'], form: 'parallel-line' })).toEqual([
      'scene.extraPoints[2].def.refs',
    ]);
    expect(point({ kind: 'reflect-plane', point: 'S', refs: ['K', 'A', 'B', 'K'], form: 'parallel-plane' })).toEqual([
      'scene.extraPoints[2].def.refs',
    ]);
    expect(point({ kind: 'cross-plane', a: 'A', b: 'C', refs: ['K', 'L', 'S', 'Z'], form: 'parallel-line' }).length).toBeGreaterThan(0);
  });

  it('round-trips a line through a point along a direction, and refuses a broken one at its own path', () => {
    const along = [
      { name: 'P', def: { kind: 'cross-plane', a: 'K', along: ['S', 'C'], refs: ['A', 'B', 'C'] } },
      {
        name: 'Q',
        def: { kind: 'cross-plane', a: 'K', along: ['S', 'C'], refs: ['K', 'L', 'S', 'C'], form: 'parallel-line', shift: '1/8' },
      },
      { name: 'R', def: { kind: 'cross-lines', a: 'K', along: ['S', 'C'], c: 'A', d: 'B' } },
    ];
    const parsed = parseDocument(pyramid([], along));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.scene.points.slice(-3).map((point) => point.def)).toEqual(along.map((item) => item.def));
    const text = JSON.stringify(canonicalDocument(parsed.document));
    const again = parseDocument(JSON.parse(text));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(JSON.stringify(canonicalDocument(again.document))).toBe(text);

    const point = (def: Record<string, unknown>) => errorPaths(pyramid([], [{ name: 'P', def }]));
    const at = 'scene.extraPoints[2].def';
    for (const kind of ['cross-plane', 'cross-lines']) {
      const rest = kind === 'cross-plane' ? { refs: ['A', 'B', 'C'] } : { c: 'A', d: 'B' };
      expect(point({ kind, a: 'K', b: 'S', along: ['S', 'C'], ...rest }), `${kind}: both`).toEqual([at]);
      expect(point({ kind, a: 'K', ...rest }), `${kind}: neither`).toEqual([at]);
      expect(point({ kind, a: 'K', along: ['S', 'S'], ...rest }), `${kind}: equal ends`).toEqual([`${at}.along`]);
      expect(point({ kind, a: 'K', along: ['S'], ...rest }), `${kind}: one end`).toEqual([`${at}.along`]);
      expect(point({ kind, a: 'K', along: 'SC', ...rest }), `${kind}: not a pair`).toEqual([`${at}.along`]);
      expect(point({ kind, a: 'K', along: ['S', 'Z'], ...rest }).length, `${kind}: unknown id`).toBeGreaterThan(0);
    }
  });

  it('holds a parallel definition in accepting plane fields and refuses it in three-point fields', () => {
    const task = (slots: Record<string, unknown>, taskKind = 'section') =>
      authored({
        taskKind,
        slots,
        statement: 'Постройте сечение плоскостью {field:plane}.',
        scene: {
          template: { id: 'pyramid', params: { n: '3', a: '6', h: '4' } },
          extraPoints: [
            { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'S' } },
            { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'S' } },
          ],
        },
      });
    const plane = { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' };
    const parsed = parseDocument(task({ plane }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.slots.plane).toEqual(plane);
    const text = JSON.stringify(canonicalDocument(parsed.document));
    const again = parseDocument(JSON.parse(text));
    expect(again.ok && JSON.stringify(canonicalDocument(again.document))).toBe(text);

    // A three-point-only field refuses a parallel definition.
    expect(errorPaths(task({ plane }, 'plane-equation'))).toEqual(['slots.plane']);
    expect(parseDocument(task({ plane }, 'plane-equation')).ok).toBe(false);
    // A plane through three points is a list; an object is only ever a parallel form.
    expect(errorPaths(task({ plane: { refs: ['K', 'L', 'S'] } }))).toEqual(['slots.plane.form']);
    expect(errorPaths(task({ plane: { refs: ['K', 'L', 'S', 'C'], form: 'parallel' } }))).toEqual(['slots.plane.form']);
    expect(errorPaths(task({ plane: { refs: ['K', 'L', 'S'], form: 'parallel-line' } }))).toEqual(['slots.plane.refs']);
    expect(errorPaths(task({ plane: { refs: 'KLSC', form: 'parallel-line' } }))).toEqual(['slots.plane.refs']);
    expect(errorPaths(task({ plane: { refs: ['K', 'L', 'S', 'Z'], form: 'parallel-line' } }))).toEqual(['slots.plane.refs']);
    // A point field or a target field never holds one.
    expect(errorPaths(task({ target: { refs: ['K', 'L', 'S', 'C'], form: 'parallel-line' } }))).toEqual(['slots.target']);
  });

  it('writes the current version and refuses a newer version', () => {
    expect(base().version).toBe(DOCUMENT_VERSION);
    const future = parseDocument({ ...base(), version: DOCUMENT_VERSION + 1 });
    expect(future.ok).toBe(false);
  });

  /**
   * The v18 → v19 step is the identity, and the sweep says so over every document the suite
   * can build: each library task loaded into the board, and boards holding every kind of
   * section v18 could write — three points, a moved plane with its moved corners, the cut of
   * a round solid with its centre. Each is written as v18 would have written it, opened, and
   * compared byte for byte; each section id is compared with the formula v18 computed it by.
   */
  /** JSON with every object's keys sorted: two writings of one value compare equal. */
  const stable = (value: unknown): string =>
    JSON.stringify(value, (_, item: unknown) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
        : item,
    );

  it('opens every v18 document unchanged, section ids included', () => {
    const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state);
    const boards: [string, AppState][] = LIBRARY.map((task) => [task.id, run(createInitialState(), { type: 'load-library-task', task })]);

    const cube = createInitialState();
    const id = (state: AppState, name: string) => state.scene.points.find((point) => point.name === name)?.id ?? '';
    const cut = run(cube, { type: 'add-section', plane: { refs: [id(cube, 'B'), id(cube, 'D'), id(cube, 'A1')] } });
    const sectionOf = (state: AppState) => state.scene.sections[0].id;
    const withParts = run(cut, { type: 'add-section-parts', id: sectionOf(cut) });
    const movedParts = run(
      withParts,
      { type: 'set-section-shift', id: sectionOf(cut), shift: '1/6' },
      { type: 'rebuild-section-parts', id: sectionOf(cut) },
    );
    boards.push(['cube with a moved section and its corners', movedParts]);

    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const body = cylinder.scene.bodies[0].id;
    const round = run(cylinder, { type: 'add-axial-section', bodyId: body }, { type: 'add-transverse-section', bodyId: body });
    const transverse = round.scene.sections.find((section) => section.target === body && section.id !== round.scene.sections[0].id);
    boards.push([
      'cylinder with its axial and transverse cuts and a centre',
      transverse ? run(round, { type: 'add-section-center', id: transverse.id }) : round,
    ]);

    let sections = 0;
    for (const [name, state] of boards) {
      const written = canonicalDocument(toDocumentState(state));
      const v18 = { ...JSON.parse(JSON.stringify(written)), version: 18 };
      const opened = parseDocument(v18);
      expect(opened.ok, name).toBe(true);
      if (!opened.ok) continue;
      expect(opened.document.version).toBe(DOCUMENT_VERSION);
      // The step changes nothing the parser would not change in a v19 file anyway…
      const direct = parseDocument(JSON.parse(JSON.stringify(written)));
      if (!direct.ok) throw new Error(name);
      expect(stable(canonicalDocument(opened.document)), name).toBe(stable(canonicalDocument(direct.document)));
      // …and everything that names a plane comes back byte for byte (up to the order of
      // keys, which the parser writes in its own order).
      for (const part of ['points', 'sections'] as const) {
        expect(stable(opened.document.scene[part]), `${name}: ${part}`).toBe(stable(written.scene[part]));
      }
      expect(stable(opened.document.slots), name).toBe(stable(written.slots));
      for (const section of opened.document.scene.sections) {
        const key = [...section.plane].sort().join('|');
        expect(section.id, name).toBe(section.target === undefined ? `x:${key}` : `x:${section.target}:${key}`);
        sections += 1;
      }
    }
    expect(boards.length).toBeGreaterThan(LIBRARY.length);
    expect(sections).toBeGreaterThanOrEqual(3);
  });
});

describe('general body templates', () => {
  const GENERAL: [string, Record<string, string>][] = [
    ['parallelepiped', { a: '4', b: '3', angle: '120', h: '5', foot: 'center' }],
    ['general-prism', { a: '6', b: '4', angle: '45', h: '4', foot: 'circumcenter' }],
    ['parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '4', foot: 'mid-AD' }],
    ['general-triangular-pyramid', { a: '6', b: '4', angle: '150', h: '4', foot: 'mid-AC' }],
    ['general-tetrahedron', { a: '6', b: '4', angle: '90', h: '9', foot: 'A' }],
  ];

  it('round-trips through the written document with the choices intact', () => {
    for (const [id, params] of GENERAL) {
      const parsed = parseDocument(
        authored({ scene: { template: { id, params } }, taskKind: 'solid-volume', slots: {}, statement: 'Найдите объём {figure}.' }),
      );
      expect(parsed.ok, id).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.scene.template, id).toEqual({ id, params });
      const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
      expect(again.ok, id).toBe(true);
      if (again.ok) expect(again.document.scene.template, id).toEqual({ id, params });
    }
  });

  it('rejects a choice the template does not list when the document is template-only', () => {
    // A triangle base has no «center», and 50° is not in the angle list.
    const wrongFoot = authored({ scene: { template: { id: 'general-prism', params: { foot: 'center' } } } });
    expect(errorPaths(wrongFoot)).toContain('scene.template.params.foot');
    const wrongAngle = authored({ scene: { template: { id: 'parallelepiped', params: { angle: '50' } } } });
    expect(errorPaths(wrongAngle)).toContain('scene.template.params.angle');
  });

  it('falls back to the default with a warning when the document lists its points', () => {
    const written = JSON.parse(JSON.stringify(canonicalDocument(base())));
    written.scene.template = { id: 'general-prism', params: { a: '4', b: '3', angle: '50', h: '5', foot: 'center' } };
    const parsed = parseDocument(written);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const paths = parsed.warnings.map((issue) => issue.path);
    expect(paths).toContain('scene.template.params.angle');
    expect(paths).toContain('scene.template.params.foot');
    expect(parsed.document.scene.template?.params).toMatchObject({ angle: '60', foot: 'mid-AB' });
  });

  it('keeps the clause flag of a parameter reference through the document text', () => {
    const parsed = parseDocument(
      authored({
        scene: { template: { id: 'general-prism', params: { a: '6', b: '4', angle: '45', h: '4', foot: 'circumcenter' } } },
        taskKind: 'solid-volume',
        slots: {},
        statement: 'Высота призмы равна {param:h}, {given:foot}. Найдите объём {figure}.',
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const flagged = (document: typeof parsed.document) => JSON.stringify(document.statement).includes('"clause":true');
    expect(flagged(parsed.document)).toBe(true);
    const again = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(parsed.document))));
    expect(again.ok && flagged(again.document)).toBe(true);
  });
});

describe('alternate-given document version boundary', () => {
  it('exports alternate givens with the current version so older clients cannot reinterpret their inputs', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'space-diagonal' });
    const written = canonicalDocument(toDocumentState(state));
    expect(written.version).toBe(DOCUMENT_VERSION);
    expect(written.scene.template?.params.definition).toBe('space-diagonal');
    expect(written.scene.template?.params).toHaveProperty('spaceDiagonal');
    expect(written.scene.template?.params).not.toHaveProperty('a');
    expect(parseDocument(JSON.parse(JSON.stringify(written))).ok).toBe(true);
  });

  it('advances every legacy template from version 21 without adding alternate givens or changing exact geometry', () => {
    for (const template of TEMPLATES.filter((template) => template.id !== 'trapezoid-prism')) {
      const params = defaultParams(template);
      for (const parameter of template.params) if (parameter.kind === 'choice' && parameter.role === 'givens') delete params[parameter.key];
      const original = sceneFromTemplate(template.id, params);
      if (!original.ok) throw new Error(original.error);
      const raw = authored({
        version: 21,
        scene: { template: { id: template.id, params }, bodies: original.scene.bodies },
        taskKind: 'solid-volume',
        slots: {},
        statement: 'Teacher wording remains verbatim.',
      });
      const parsed = parseDocument(raw);
      expect(parsed.ok, template.id).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.version, template.id).toBe(DOCUMENT_VERSION);
      expect(parsed.document.scene.template?.params, template.id).toEqual(params);
      const before = resolveScene(original.scene);
      const after = resolveScene(parsed.document.scene);
      expect(
        after.valid.map((point) => point.id),
        template.id,
      ).toEqual(before.valid.map((point) => point.id));
      for (const point of before.valid)
        expect(vEq(after.byId.get(point.id)!.position!, point.position), `${template.id}: ${point.name}`).toBe(true);
      expect(parsed.document.scene.bodies, template.id).toEqual(original.scene.bodies);
      expect(
        parsed.document.statement.mode === 'scene' &&
          parsed.document.statement.nodes.map((node) => (node.kind === 'text' ? node.text : '')).join(''),
        template.id,
      ).toBe('Teacher wording remains verbatim.');
    }
  });

  it('preserves listed coordinates, constructions, and generator-free teacher prose in a version 21 lesson', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    state = reducer(state, { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
    const written = canonicalDocument(toDocumentState(state));
    const raw = JSON.parse(JSON.stringify(written));
    raw.version = 21;
    delete raw.scene.template.params.definition;
    delete raw.scene.template.params.volumeUnknown;
    raw.scene.points[0].name = 'Teacher vertex';
    raw.scene.points[0].def.x = '1/7';
    raw.statement = {
      mode: 'scene',
      edited: false,
      nodes: [
        { id: 'teacher-text', kind: 'text', text: 'A teacher-authored statement with its own wording: ' },
        { id: 'teacher-reference', kind: 'reference', reference: { kind: 'parameter', key: 'a' } },
      ],
    };
    const parsed = parseDocument(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    expect(parsed.document.scene.points).toEqual(raw.scene.points);
    expect(parsed.document.scene.sections).toEqual(raw.scene.sections);
    expect(parsed.document.statement).toEqual(raw.statement);
    expect(parsed.document.scene.template).toEqual({ id: 'cube', params: { a: '4' } });
  });
});

describe('dynamic mathematical premise references', () => {
  const withReference = (reference: Record<string, unknown>) =>
    authored({
      statement: { mode: 'scene', edited: true, nodes: [{ id: 'premise', kind: 'reference', reference }] },
    });

  it('preserves optional figure-kind and point-construction flags through current-version writing and reading', () => {
    for (const reference of [
      { kind: 'figure', definition: true },
      { kind: 'point', pointId: 'A', definition: true },
    ]) {
      const parsed = parseDocument(withReference(reference));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const written = canonicalDocument(parsed.document);
      expect(written.version).toBe(DOCUMENT_VERSION);
      const reopened = parseDocument(JSON.parse(JSON.stringify(written)));
      expect(reopened.ok).toBe(true);
      if (!reopened.ok) continue;
      expect(reopened.document.statement.mode === 'scene' && reopened.document.statement.nodes[0]).toEqual({
        id: 'premise',
        kind: 'reference',
        reference,
      });
    }
  });

  it('keeps ordinary references ordinary and normalizes an explicit false flag to absence', () => {
    for (const definition of [undefined, false]) {
      for (const reference of [{ kind: 'figure' }, { kind: 'point', pointId: 'A' }]) {
        const parsed = parseDocument(withReference({ ...reference, definition }));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) continue;
        expect(parsed.document.statement.mode === 'scene' && parsed.document.statement.nodes[0]).toEqual({
          id: 'premise',
          kind: 'reference',
          reference,
        });
      }
    }
  });

  it('rejects a malformed definition flag at its own path instead of discarding its meaning', () => {
    for (const definition of [null, 'true', 'definition', 1, [], {}]) {
      for (const reference of [{ kind: 'figure' }, { kind: 'point', pointId: 'A' }]) {
        expect(errorPaths(withReference({ ...reference, definition }))).toContain('statement.nodes[0].reference.definition');
      }
    }
    for (const reference of [
      { kind: 'line', a: 'A', b: 'B' },
      { kind: 'face', refs: ['A', 'B', 'C'] },
      { kind: 'parameter', key: 'a' },
      { kind: 'taskField', key: 'l1' },
    ])
      expect(errorPaths(withReference({ ...reference, definition: true }))).toContain('statement.nodes[0].reference.definition');
  });

  it('preserves whole-given parameter references and normalizes false to ordinary value references', () => {
    for (const key of ['a', 'definition'])
      for (const clause of [undefined, false, true]) {
        const parsed = parseDocument(withReference({ kind: 'parameter', key, clause }));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) continue;
        const written = canonicalDocument(parsed.document);
        const reopened = parseDocument(JSON.parse(JSON.stringify(written)));
        expect(reopened.ok).toBe(true);
        if (!reopened.ok) continue;
        expect(reopened.document.statement.mode === 'scene' && reopened.document.statement.nodes[0]).toEqual({
          id: 'premise',
          kind: 'reference',
          reference: { kind: 'parameter', key, ...(clause === true ? { clause: true } : {}) },
        });
      }
  });

  it('rejects malformed whole-given flags instead of silently reducing a premise to its value', () => {
    for (const clause of [null, 'true', 'clause', 1, [], {}]) {
      expect(errorPaths(withReference({ kind: 'parameter', key: 'a', clause }))).toContain('statement.nodes[0].reference.clause');
    }
  });

  it('rejects a whole-given flag attached to a different mathematical reference kind', () => {
    for (const reference of [
      { kind: 'figure' },
      { kind: 'point', pointId: 'A' },
      { kind: 'line', a: 'A', b: 'B' },
      { kind: 'face', refs: ['A', 'B', 'C'] },
      { kind: 'body', bodyId: 'body-1' },
      { kind: 'polyhedron', polyhedronId: 'polyhedron-1' },
      { kind: 'taskField', key: 'l1' },
    ])
      for (const clause of [false, true]) {
        expect(errorPaths(withReference({ ...reference, clause }))).toContain('statement.nodes[0].reference.clause');
      }
  });

  it('preserves a missing point construction reference with the ordinary repair warning', () => {
    const reference = { kind: 'point', pointId: 'gone', definition: true };
    const parsed = parseDocument(withReference(reference));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings.some((issue) => issue.path === 'statement.nodes[0].reference')).toBe(true);
    expect(parsed.document.statement.mode === 'scene' && parsed.document.statement.nodes[0]).toEqual({
      id: 'premise',
      kind: 'reference',
      reference,
    });
  });
});
