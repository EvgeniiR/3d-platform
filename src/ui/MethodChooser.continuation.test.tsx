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
      expect(host.querySelector('input[value="traces"] + span')?.textContent).toContain(traceContinuationDescription(continuation));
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
