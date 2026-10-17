import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { COORDINATE_C2_FIXTURES, type CoordinateC2Fixture } from '../bench/references.coordinate-c2-fixtures';
export function coordinateFixtureInput(fixture: CoordinateC2Fixture) {
  const scene = templateScene(fixture.template.id, { ...fixture.template.params });
  scene.points.push(...fixture.extras.map((p) => ({ id: p.name, name: p.name, role: 'aux' as const, def: { ...p.def } })));
  return assembleSolveInput({
    scene,
    taskKind: 'section',
    slots: {
      plane: fixture.plane.form ? { refs: [...fixture.plane.refs], form: fixture.plane.form } : [...fixture.plane.refs],
    },
  });
}

export function coordinateFixture(id: string): CoordinateC2Fixture {
  const fixture = COORDINATE_C2_FIXTURES.find((f) => f.id === id);
  if (!fixture) throw new Error('Unknown coordinate fixture');
  return fixture;
}
