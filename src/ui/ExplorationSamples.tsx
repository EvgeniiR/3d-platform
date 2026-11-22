import { useId, useState } from 'react';
import { tr } from '../i18n/messages';
import { ratCmp, ratEq, type Rat } from '../math/rational';
import type { ExplorationReading } from '../model/explorationMeasures';
import { Button } from './atoms';
import './explorationSamples.css';

export interface ExplorationChoice {
  id: string;
  label: string;
}

interface Sample extends ExplorationReading {
  share: Rat;
  position: string;
}

/** A teacher's readings at chosen stops. Opening the panel or choosing a quantity reveals no value. */
export function ExplorationSamples({
  choices,
  share,
  position,
  measure,
}: {
  choices: readonly ExplorationChoice[];
  share: Rat;
  position: string;
  measure: (id: string) => ExplorationReading;
}) {
  const choiceId = useId();
  const [selected, setSelected] = useState('');
  const [samples, setSamples] = useState<Sample[]>([]);

  return (
    <div className="exploration-samples" data-testid="exploration-samples">
      <label htmlFor={choiceId}>{tr('Что измерить')}</label>
      <select
        id={choiceId}
        className="select"
        value={selected}
        onChange={(event) => {
          setSelected(event.target.value);
          setSamples([]);
        }}
      >
        <option value="">{tr('Выберите величину')}</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      <div className="exploration-samples__actions">
        <Button
          disabled={!choices.some((choice) => choice.id === selected)}
          onClick={() => {
            const sample = { share, position, ...measure(selected) };
            setSamples((previous) =>
              [...previous.filter((entry) => !ratEq(entry.share, share)), sample].sort((a, b) => ratCmp(a.share, b.share)),
            );
          }}
        >
          {tr('Измерить в этом положении')}
        </Button>
        {samples.length > 0 ? (
          <Button variant="ghost" onClick={() => setSamples([])}>
            {tr('Очистить измерения')}
          </Button>
        ) : null}
      </div>
      {samples.length > 0 ? (
        <div className="exploration-samples__readings">
          <table aria-label={tr('Измерения в выбранных положениях')}>
            <thead>
              <tr>
                <th scope="col">{tr('Положение')}</th>
                <th scope="col">{tr('Точное значение')}</th>
              </tr>
            </thead>
            <tbody>
              {samples.map((sample) => (
                <tr key={sample.position} data-testid="exploration-reading">
                  <th scope="row">{sample.position}</th>
                  <td>
                    {sample.value ?? tr('Недоступно')}
                    {sample.detail ? <span className="hint">{sample.detail}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
