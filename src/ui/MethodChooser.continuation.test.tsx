// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import type { SolutionMethodOption } from '../solve/methods';
import { getSolutionMethodSpec, traceContinuationDescription } from '../solve/solutionMethodSpecs';
import type { Solution, SolutionMethod } from '../solve/types';
import { MethodChooser } from './MethodChooser';

it('keeps the chosen method and open radio names stable as continuation evidence arrives and clears', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let chosen: SolutionMethod = 'coordinate';
  let argument: Solution['argument'];
  let pending = true;
  const render = () => {
    const options: SolutionMethodOption[] = (['coordinate', 'traces'] as const).map((method) => ({
      ...getSolutionMethodSpec(method, 'section'),
      available: !pending,
      argument: method === 'traces' ? argument : undefined,
    }));
    root.render(
      <MethodChooser
        method={chosen}
        options={options}
        ready
        status={pending ? 'pending' : undefined}
        formulaOnly={false}
        reason={null}
        onChange={(method) => {
          chosen = method;
          render();
        }}
        routeFallback={false}
        onRoute={() => undefined}
      />,
    );
  };
  const change = () => host.querySelector<HTMLButtonElement>('.method-line button')!;
  const label = getSolutionMethodSpec('traces').label;
  try {
    await act(async () => render());
    await act(async () => change().click());
    expect(host.querySelector('input[value="traces"] + span strong')?.textContent).toBe(label);
    await act(async () => host.querySelector<HTMLInputElement>('input[value="traces"]')!.click());
    const name = host.querySelector('.method-line strong');
    expect(name?.textContent).toBe(label);
    expect(host.querySelector('.method-continuation')).toBeNull();
    expect(host.querySelector('fieldset')).toBeNull();
    for (const continuation of ['traces-coordinate', 'school'] as const) {
      argument = continuation;
      await act(async () => render());
      expect(host.querySelector('.method-line strong')).toBe(name);
      expect(name?.textContent).toBe(label);
      // The actual coordinate tail remains visible while the chooser is folded.
      expect(host.querySelector('.method-continuation')?.textContent).toBe(traceContinuationDescription(continuation));
      pending = false;
      await act(async () => render());
      expect(name?.textContent).toBe(label);
      await act(async () => change().click());
      expect(host.querySelector('input[value="traces"] + span strong')?.textContent).toBe(label);
      expect(host.querySelector<HTMLInputElement>('input[value="traces"]')?.checked).toBe(true);
      const details = host.querySelector<HTMLInputElement>('input[value="traces"]')!.closest('.method-option')!.querySelector('details')!;
      await act(async () => details.querySelector('summary')!.click());
      expect(details.open).toBe(true);
      expect(details.textContent).toContain(traceContinuationDescription(continuation));
      await act(async () => change().click());
    }
    argument = undefined;
    pending = true;
    await act(async () => render());
    expect(name?.textContent).toBe(label);
    expect(host.querySelector('.method-continuation')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});

it('names a sole selected construction without inventing alternative choices and clears it with the solution', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const options: SolutionMethodOption[] = [{ ...getSolutionMethodSpec('traces', 'section'), available: true, argument: 'school' }];
  const face = { kind: 'traces' as const, sections: [] };
  const diagonal = { kind: 'traces' as const, sections: [['A', 'C', 'C1', 'A1']] };
  const render = (solution?: Pick<Solution, 'route' | 'routeLabel' | 'routes'>) =>
    root.render(
      <MethodChooser
        method="traces"
        options={options}
        ready
        formulaOnly={false}
        reason={null}
        onChange={() => undefined}
        route={solution?.route}
        routeLabel={solution?.routeLabel}
        routes={solution?.routes}
        routeFallback={false}
        onRoute={() => undefined}
      />,
    );
  try {
    await act(async () => render({ route: face, routeLabel: 'selected face construction' }));
    expect(host.querySelector('.method-line__route')?.textContent).toContain('selected face construction');
    await act(async () => host.querySelector<HTMLButtonElement>('.method-line button')!.click());
    expect(host.querySelector('.route-choice select')).toBeNull();
    // Existing multi-route producers remain readable before they supply the explicit label.
    await act(async () =>
      render({
        route: diagonal,
        routes: [
          { code: face, label: 'face construction', cost: 1 },
          { code: diagonal, label: 'diagonal construction', cost: 2 },
        ],
      }),
    );
    expect(host.querySelector('.method-line__route')?.textContent).toContain('diagonal construction');
    expect(host.querySelector<HTMLSelectElement>('.route-choice select')?.value).toBe('traces:A,C,C1,A1');
    await act(async () => render());
    expect(host.querySelector('.method-line__route')).toBeNull();
    expect(host.querySelector('.route-choice')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
