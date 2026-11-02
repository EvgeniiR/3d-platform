// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FormOperandContext, OperandSelect } from './OperandSelect';
import { useFormOperand } from '../../app/useFormOperand';
import type { FormOperandKind } from '../../app/formOperand';
import type { SceneObjectSelection } from '../../app/selection';

it.each([
  ['point', 'A', { kind: 'point', id: 'A' }],
  ['face', 'A|B|C', { kind: 'face', ids: ['C', 'A', 'B'] }],
  ['body', 'sphere', { kind: 'body', id: 'sphere' }],
  ['plane', 'section:s1', { kind: 'section', id: 's1' }],
] as [FormOperandKind, string, SceneObjectSelection][])(
  'fills only the requested %s operand and cancellation retains the draft',
  async (operand, value, selection) => {
    Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
    const host = document.createElement('div');
    const root = createRoot(host);
    let api!: ReturnType<typeof useFormOperand>;
    function Harness() {
      api = useFormOperand(['document', 'add']);
      const [draft, setDraft] = useState('');
      return (
        <FormOperandContext.Provider value={{ active: api.request?.owner ?? null, start: api.start, cancel: api.cancel }}>
          <OperandSelect
            operand={operand}
            value={draft}
            onChange={setDraft}
            options={[
              { value: '', label: 'Choose' },
              { value, label: 'Named operand' },
            ]}
            ariaLabel="Operand"
          />
          <input aria-label="Unrelated exact dimension" defaultValue="sqrt(3)/2" />
        </FormOperandContext.Provider>
      );
    }
    try {
      await act(async () => root.render(<Harness />));
      const drawing = () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'На чертеже')!;
      await act(async () => drawing().click());
      const stale = api.request!;
      await act(async () => api.cancel());
      expect(host.querySelector('select')!.value).toBe('');
      expect(stale.pick(selection)).toBe(false);
      await act(async () => drawing().click());
      await act(async () => {
        expect(api.pick({ kind: 'point', id: 'unavailable' })).toBe(false);
      });
      expect(api.request).not.toBeNull();
      await act(async () => {
        expect(api.pick(selection)).toBe(true);
      });
      expect(host.querySelector('select')!.value).toBe(value);
      expect(host.querySelector('input[aria-label="Unrelated exact dimension"]')!.getAttribute('value')).toBe('sqrt(3)/2');
      expect(api.request).toBeNull();
      await act(async () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'По имени')!.click());
      await act(async () => host.querySelector<HTMLButtonElement>('.construction-operand-picker__options button')!.click());
      expect(host.querySelector('select')!.value).toBe(value);
    } finally {
      await act(async () => root.unmount());
    }
  },
);

it('blocks both entry routes and retained captures when the field becomes disabled', async () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  const changed = vi.fn();
  let disabled = false;
  let api!: ReturnType<typeof useFormOperand>;
  function Harness() {
    api = useFormOperand(['document']);
    return (
      <FormOperandContext.Provider value={{ active: api.request?.owner ?? null, start: api.start, cancel: api.cancel }}>
        <OperandSelect
          operand="point"
          disabled={disabled}
          value=""
          onChange={changed}
          options={[
            { value: '', label: 'Choose' },
            { value: 'A', label: 'A' },
          ]}
          ariaLabel="Operand"
        />
      </FormOperandContext.Provider>
    );
  }
  const render = async () => act(async () => root.render(<Harness />));
  try {
    await render();
    await act(async () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'На чертеже')!.click());
    const retained = api.request!;
    disabled = true;
    await render();
    expect(api.request).toBeNull();
    expect(retained.pick({ kind: 'point', id: 'A' })).toBe(false);
    expect(host.querySelector('select')!.disabled).toBe(true);
    for (const button of host.querySelectorAll('button')) {
      expect(button.disabled).toBe(true);
      await act(async () => button.click());
    }
    expect(host.querySelector('.construction-operand-picker')).toBeNull();
    expect(changed).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
  }
});
