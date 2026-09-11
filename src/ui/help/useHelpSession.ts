import { useRef, useState } from 'react';

export const HELP_TOPICS = [
  { id: 'start', title: 'Первый урок' },
  { id: 'input', title: 'Как вводить значения' },
  { id: 'build', title: 'Построить и изменить' },
  { id: 'solve', title: 'Задать и решить задачу' },
  { id: 'draw', title: 'Чертёж и набросок' },
  { id: 'save', title: 'Сохранить и показать' },
  { id: 'trouble', title: 'Если не получается' },
] as const;
export type HelpTopicId = typeof HELP_TOPICS[number]['id'];

/** Reading position lives only in the current page, outside scene persistence and undo. */
export function useHelpSession(initialTopic: HelpTopicId = 'start') {
  const [topic, setTopic] = useState<HelpTopicId>(initialTopic);
  const [step, setStep] = useState(0);
  const [navigationRevision, setNavigationRevision] = useState(0);
  const [returnStep, setReturnStep] = useState<number | null>(null);
  const [companion, setCompanion] = useState(false);
  const [disclosures, setDisclosures] = useState<Record<string, boolean>>({});
  const scroll = useRef<Record<string, number>>({});
  const selectTopic = (next: HelpTopicId) => { setTopic(next); setReturnStep(null); };
  const reference = (next: HelpTopicId) => {
    if (topic === 'start') setReturnStep(step);
    setTopic(next);
  };
  const moveStep = (next: number) => {
    scroll.current[`start:${next}`] = 0; setStep(next); setNavigationRevision((value) => value + 1);
  };
  const restart = () => { setTopic('start'); moveStep(0); setReturnStep(null); };
  return { topic, setTopic, step, setStep, returnStep, setReturnStep, companion, setCompanion,
    disclosures, setDisclosures, scroll, selectTopic, reference, restart, moveStep, navigationRevision };
}
export type HelpSession = ReturnType<typeof useHelpSession>;
