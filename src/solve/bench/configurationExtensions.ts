/** Bounded inputs for new authoring families; these builders never invoke a solver. */
import { radToPlain } from '../../math/format';
import { computeFigure } from '../../model/figure';
import { mapDefinitionRefs } from '../../model/definitions';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolveScene } from '../../model/resolveScene';
import { sceneFromTemplate } from '../../model/sceneTemplate';
import { updateSection, withSection } from '../../model/sceneObjects';
import { TEMPLATES } from '../../model/templates';
import { planSectionPolyhedra } from '../../app/sectionPolyhedra';
import { loadLibraryTask, type LibraryExtraPoint, type LibraryPointDef, type LibraryTask } from '../../tasks/library';
import { slotPlaneRef } from '../types';
import type { CoverageCase } from './coverage';

export const EXTENDED_CONFIGURATION_DOMAIN = {
  inverseVolume: 'Every registered volumeUnknown key, one exact positive direct baseline, recovered and derived segment targets.',
  sectionParts: ['cube native-vertex cut', 'cube translated hexagonal cut', 'regular square-pyramid authored-midpoint cut'],
  boundary: 'Representative authoring inputs; the broader geometric matrix remains a separate declared finite product.',
} as const;

function inverseTarget(id: string, unknown: string): { segment: string[]; extras: LibraryExtraPoint[] } {
  const triangle = ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id);
  if (unknown === 'a') return { segment: ['A', 'B'], extras: [] };
  if (unknown === 'b') return { segment: id === 'trapezoid-prism' ? ['C', 'D'] : ['A', triangle ? 'C' : 'D'], extras: [] };
  if (unknown === 'c') return { segment: ['A', 'A1'], extras: [] };
  if (unknown === 'k') return { segment: ['D', 'H'], extras: [{ name: 'H', def: { kind: 'foot-line', point: 'D', a: 'A', b: 'B' } }] };
  if (id === 'pyramid') return { segment: ['S', 'O'], extras: [{ name: 'O', def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'] } }] };
  return { segment: [id === 'general-tetrahedron' ? 'D' : id.endsWith('pyramid') ? 'S' : 'A1', 'A'], extras: [] };
}

/** Original dimensions supply a positive exact V; no expected solver result or support promise is generated. */
export function enumerateInverseVolumeConfigurations(): CoverageCase[] {
  const tasks: CoverageCase[] = [];
  for (const template of TEMPLATES.filter((template) => template.volumeUnknowns?.length)) {
    const id = template.id;
    const direct = sceneFromTemplate(id, {
      a: id === 'trapezoid-prism' ? '6' : '3',
      b: id === 'trapezoid-prism' ? '2' : '4',
      c: '5',
      h: '5',
      k: '3',
      n: '4',
      angle: '90',
      foot: 'A',
      origin: 'center',
    });
    if (!direct.ok) throw new Error(`Inverse configuration baseline ${id}: ${direct.error}`);
    const resolved = resolveScene(direct.scene);
    const volume = measuresOfPolyhedron(computeFigure(direct.scene, resolved).faces.map((face) => face.positions))!.volume;
    for (const unknown of template.volumeUnknowns!) {
      const params: Record<string, string> = { ...direct.scene.template!.params, volumeUnknown: unknown, volume: radToPlain(volume) };
      delete params[unknown];
      const target = inverseTarget(id, unknown);
      for (const role of ['recovered-dimension', 'derived-segment'] as const) {
        tasks.push({
          id: `configuration/inverse-volume/${id}/${unknown}/${role}`,
          title: `Inverse volume: ${id}, ${unknown}, ${role}`,
          statement: 'The volume and remaining dimensions are given. Find the selected segment length.',
          template: { id, params },
          extras: role === 'recovered-dimension' ? target.extras : [{ name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } }],
          kind: 'segment-length',
          slots: { segment: role === 'recovered-dimension' ? target.segment : ['A', 'M'] },
          methods: ['synthetic', 'traces', 'volume', 'coordinate'],
          topic: 'volumes',
          coverage: { family: 'inverse-volume', unknown, target: role },
        });
      }
    }
  }
  return tasks;
}

/** Run the actual pure construction planner, then express its existing point/body definitions as loadable inputs. */
export function enumerateSectionPartConfigurations(): CoverageCase[] {
  const seeds: { task: LibraryTask; shift?: string }[] = [
    {
      task: {
        id: 'cube-native',
        title: 'Native-vertex cut',
        statement: 'Cut the cube by the selected plane.',
        template: { id: 'cube', params: { a: '4' } },
        kind: 'section',
        slots: { plane: ['B', 'D', 'A1'] },
      },
    },
    {
      task: {
        id: 'cube-translated',
        title: 'Translated hexagonal cut',
        statement: 'Cut the cube by the translated plane.',
        template: { id: 'cube', params: { a: '4' } },
        kind: 'section',
        slots: { plane: ['B', 'D', 'A1'] },
      },
      shift: '1/6',
    },
    {
      task: {
        id: 'pyramid-midpoints',
        title: 'Midpoint cut',
        statement: 'Cut the pyramid at the four lateral-edge midpoints.',
        template: { id: 'pyramid', params: { n: '4', a: '6', h: '5' } },
        kind: 'section',
        slots: { plane: ['M', 'N', 'K'] },
        extras: ['A', 'B', 'C', 'D'].map((vertex, index) => ({
          name: ['M', 'N', 'K', 'L'][index],
          def: { kind: 'midpoint', a: 'S', b: vertex },
        })),
      },
    },
  ];
  const tasks: CoverageCase[] = [];
  for (const { task, shift } of seeds) {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(`Section-parts configuration ${task.id}: ${loaded.error}`);
    const ref = slotPlaneRef(loaded.loaded.slots.plane)!;
    let scene = withSection(loaded.loaded.scene, ref);
    const section = scene.sections[0].id;
    if (shift) scene = updateSection(scene, section, { shift });
    const resolved = resolveScene(scene);
    const plan = planSectionPolyhedra(scene, resolved, computeFigure(scene, resolved).faces, section);
    if (!plan.ok) throw new Error(`Section-parts configuration ${task.id}: ${plan.reason}`);
    const names = new Map(plan.scene.points.map((point) => [point.id, point.name]));
    const name = (id: string) => names.get(id)!;
    const extras = plan.scene.points
      .filter((point) => point.role === 'aux')
      .map((point) => ({
        name: point.name,
        def: mapDefinitionRefs(point.def, name) as LibraryPointDef,
      }));
    const polyhedra = plan.scene.polyhedra.map((body) => body.refs.map(name));
    const token = (body: string) => `polyhedron-${plan.scene.polyhedra.findIndex((candidate) => candidate.id === body) + 1}`;
    for (const role of ['negative-volume', 'positive-volume', 'ordered-ratio'] as const) {
      const ratio = role === 'ordered-ratio';
      tasks.push({
        id: `configuration/section-parts/${task.id}/${role}`,
        title: `Section parts: ${task.id}, ${role}`,
        statement: 'Measure the constructed complementary polyhedra.',
        template: task.template,
        extras,
        polyhedra,
        kind: ratio ? 'volume-ratio' : 'solid-volume',
        slots: ratio
          ? { numerator: [token(plan.bodies[0])], denominator: [token(plan.bodies[1])] }
          : { body: [token(plan.bodies[role === 'negative-volume' ? 0 : 1])] },
        methods: ['synthetic', 'traces', 'volume', 'coordinate'],
        topic: 'volumes',
        coverage: { family: 'section-parts', construction: 'section-two-polyhedra', target: role, ...(shift ? { shift } : {}) },
      });
    }
  }
  return tasks;
}
