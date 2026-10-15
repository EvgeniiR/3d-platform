import { tr } from '../../i18n/messages';
import { useRef, useState } from 'react';

export const HELP_TOPICS = [
  { id: 'start', title: tr('Первый чертёж') },
  { id: 'input', title: tr('Как вводить значения') },
  { id: 'build', title: tr('Построить и изменить') },
  { id: 'solve', title: tr('Задать и решить задачу') },
  { id: 'draw', title: tr('Чертёж и набросок') },
  { id: 'save', title: tr('Сохранить и разобрать') },
  { id: 'trouble', title: tr('Если не получается') },
] as const;
export type HelpTopicId = (typeof HELP_TOPICS)[number]['id'];

/** Reading position is page-local; practical achievements belong to the actual scene. */
export function useHelpSession(initialTopic: HelpTopicId = 'start') {
  const [topic, setTopic] = useState<HelpTopicId>(initialTopic);
  const [returnToStart, setReturnToStart] = useState(false);
  const [disclosures, setDisclosures] = useState<Record<string, boolean>>({});
  const scroll = useRef<Record<string, number>>({});
  const selectTopic = (next: HelpTopicId) => {
    setTopic(next);
    setReturnToStart(false);
  };
  const reference = (next: HelpTopicId) => {
    if (topic === 'start') setReturnToStart(true);
    setTopic(next);
  };
  return { topic, returnToStart, disclosures, setDisclosures, scroll, selectTopic, reference };
}
export type HelpSession = ReturnType<typeof useHelpSession>;
