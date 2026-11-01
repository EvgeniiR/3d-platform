// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../../app/store';
import { smallCubeFaces } from '../../app/polyhedronFaces.testSupport';
import type { SceneObjectSelection } from '../../app/selection';
import { setAppLocale } from '../../i18n/locale';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { FigurePanel } from './FigurePanel';

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  host?.remove();
  host = null;
  setAppLocale('ru');
});
async function renderFace(kind: 'polyhedron-face' | 'polyhedron', forceVisible = false) {
  const { scene, body, id, resolved } = smallCubeFaces();
  if (forceVisible) scene.polyhedra[0].hidden = true;
  const geometry = computeFigure(scene, resolved);
  const onSelect = vi.fn(),
    onHover = vi.fn();
  const selection: SceneObjectSelection = kind === 'polyhedron' ? { kind, id } : { kind, polyhedronId: id, ids: [...body.faces[0].ids] };
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <FigurePanel
        state={{ ...createInitialState(), scene, ...(forceVisible ? { taskKind: 'solid-volume' as const, slots: { body: [id] } } : {}) }}
        resolved={resolved}
        circles={[]}
        polyhedra={[body]}
        sections={[]}
        bodies={[]}
        figureAnalysis={geometry.analysis}
        faces={geometry.faces}
        projectionBase={null}
        edges={topologyEdgeKeys(geometry.faces)}
        selections={[selection]}
        onSelect={onSelect}
        onHover={onHover}
        route="overview"
        onRoute={() => undefined}
        dispatch={() => undefined}
      />,
    ),
  );
  return { panel: host, onSelect, onHover, id, selection };
}
const button = (panel: HTMLElement, text: string) =>
  [...panel.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === text)!;

describe('owner-aware polyhedron face inspector', () => {
  it.each(['ru', 'en'] as const)('keeps dimensions and owner alternatives explicit in %s without figure constructors', async (locale) => {
    setAppLocale(locale);
    const { panel, onSelect, id } = await renderFace('polyhedron-face');
    expect(panel.querySelector('[data-inspects="polyhedron-face"]')).not.toBeNull();
    expect(panel.querySelector('.measure-list')).toBeNull();
    const show = button(panel, locale === 'ru' ? 'Показать размеры' : 'Show dimensions');
    expect(show).toBeDefined();
    await act(async () => show.click());
    expect(panel.querySelector('.measure-list')).not.toBeNull();
    const labels = [...panel.querySelectorAll('button')].map((button) => button.textContent?.trim());
    expect(labels.some((label) => /Построить|Construct|Развёртка|Net/.test(label ?? ''))).toBe(false);
    const other = button(panel, locale === 'ru' ? 'Грани в этой плоскости' : 'Faces in this plane');
    expect(other?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => other.click());
    const main = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) =>
      node.textContent?.includes(locale === 'ru' ? 'основной фигуры' : 'main figure'),
    )!;
    await act(async () => main.click());
    expect(onSelect.mock.lastCall?.[0]).toMatchObject({ kind: 'face' });
    await act(async () => button(panel, locale === 'ru' ? 'Свойства многогранника' : 'Polyhedron properties').click());
    expect(onSelect.mock.lastCall?.[0]).toEqual({ kind: 'polyhedron', id });
  });

  it('offers the face list for an effectively visible raw-hidden body without clearing its flag', async () => {
    const { panel } = await renderFace('polyhedron', true);
    expect(button(panel, 'Грани многогранника')).toBeDefined();
  });

  it('offers the body face list behind a disclosure and focuses the selected owner', async () => {
    const { panel, onSelect, onHover, id } = await renderFace('polyhedron');
    const list = button(panel, 'Грани многогранника');
    expect(list.getAttribute('aria-expanded')).toBe('false');
    await act(async () => list.click());
    const face = [...panel.querySelectorAll<HTMLButtonElement>('button')].find((node) => node.textContent?.startsWith('грань '))!;
    await act(async () => face.focus());
    expect(onHover.mock.lastCall?.[0]).toMatchObject({ kind: 'polyhedron-face', polyhedronId: id });
    await act(async () => face.click());
    expect(onSelect.mock.lastCall?.[0]).toMatchObject({ kind: 'polyhedron-face', polyhedronId: id });
  });
});
