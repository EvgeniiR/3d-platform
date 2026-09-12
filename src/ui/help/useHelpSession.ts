import { useRef, useState } from 'react';

export const HELP_TOPICS = [
  { id: 'start', title: 'Первый чертёж' },
  { id: 'input', title: 'Как вводить значения' },
  { id: 'build', title: 'Построить и изменить' },
  { id: 'solve', title: 'Задать и решить задачу' },
  { id: 'draw', title: 'Чертёж и набросок' },
  { id: 'save', title: 'Сохранить и показать' },
  { id: 'trouble', title: 'Если не получается' },
] as const;
export type HelpTopicId = typeof HELP_TOPICS[number]['id'];

/** Reading position is page-local; practical achievements belong to the actual scene. */
export function useHelpSession(initialTopic: HelpTopicId = 'start') {
  const [topic, setTopic] = useState<HelpTopicId>(initialTopic);
  const [returnToStart, setReturnToStart] = useState(false);
  const [disclosures, setDisclosures] = useState<Record<string, boolean>>({});
  const scroll = useRef<Record<string, number>>({});
  const selectTopic = (next: HelpTopicId) => { setTopic(next); setReturnToStart(false); };
  const reference = (next: HelpTopicId) => { if (topic === 'start') setReturnToStart(true); setTopic(next); };
  return { topic, returnToStart, disclosures, setDisclosures, scroll, selectTopic, reference };
}
export type HelpSession = ReturnType<typeof useHelpSession>;
