// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { FormOperandRequest } from '../../app/formOperand';
import type { SceneObjectSelection } from '../../app/selection';
import { createInitialState } from '../../app/store';
import { modelOf } from '../../app/workspaceView/model.testSupport';
import { canonicalFaceKey } from '../../model/sceneObjects';
import { FigurePanel } from './FigurePanel';

it.each([false, true])('starts from the selected rectangle or pair and keeps the source during capture (pair = %s)', async (pair) => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const state = createInitialState();
  const model = modelOf(state);
  const base = ['A', 'B', 'C', 'D'];
  const side = ['A', 'B', 'B1', 'A1'];
  const selections: SceneObjectSelection[] = [{ kind: 'face', ids: base }, ...(pair ? [{ kind: 'face' as const, ids: side }] : [])];
  const dispatch = vi.fn();
  const start = vi.fn<(request: FormOperandRequest) => void>();
  const onSelect = vi.fn();
  const button = (text: string, scope: HTMLElement = host) =>
    [...scope.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === text)!;
  const field = (name: string) => host.querySelector<HTMLSelectElement>(`select[aria-label="${name}"]`)!;
  const pick = async (label: string, selection: SceneObjectSelection) => {
    await act(async () => button('На чертеже', field(label).closest('.field') as HTMLElement).click());
    const request = start.mock.lastCall![0];
    expect(request.retainSource).toBe(true);
    await act(async () => {
      expect(request.pick(selection)).toBe(true);
    });
  };
  try {
    await act(async () =>
      root.render(
        <FigurePanel
          state={state}
          resolved={model.resolved}
          circles={model.circles}
          polyhedra={model.polyhedra}
          sections={model.sections}
          bodies={model.bodies}
          faces={model.geometry.faces}
          figureAnalysis={model.geometry.analysis}
          projectionBase={null}
          edges={model.topologyEdges}
          selections={selections}
          onSelect={onSelect}
          onHover={() => undefined}
          route="overview"
          onRoute={() => undefined}
          onStartFormOperand={start}
          dispatch={dispatch}
        />,
      ),
    );
    await act(async () => button('Построить маршрут по поверхности…').click());
    expect(field('Грань начала маршрута').value).toBe(canonicalFaceKey(base));
    expect(field('Грань конца маршрута').value).toBe(pair ? canonicalFaceKey(side) : '');
    expect(button('Построить маршрут').disabled).toBe(true);
    if (!pair) await pick('Грань конца маршрута', { kind: 'face', ids: side });
    await pick('Начало маршрута', { kind: 'point', id: 'D' });
    await pick('Конец маршрута', { kind: 'point', id: 'A1' });
    expect(onSelect).not.toHaveBeenCalled();

    await act(async () => button('Построить маршрут').click());
    expect(dispatch).toHaveBeenCalledWith({
      type: 'add-derived-point',
      reveal: true,
      def: {
        kind: 'surface-route-crossing',
        firstFace: model.geometry.faces.find((face) => canonicalFaceKey(face.ids) === canonicalFaceKey(base))?.ids,
        secondFace: model.geometry.faces.find((face) => canonicalFaceKey(face.ids) === canonicalFaceKey(side))?.ids,
        from: 'D',
        to: 'A1',
      },
    });
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
