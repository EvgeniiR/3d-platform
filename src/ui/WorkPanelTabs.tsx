/** Keyboard and pointer navigation for the work panel's retained bodies. */
import type { RefObject } from 'react';
import { tr } from '../i18n/messages';
import type { WorkPanelTab } from '../app/useShellLayout';
export function WorkPanelTabs({
  value,
  onChange,
  constructionRef,
  problemRef,
  solutionRef,
  solutionAvailable,
  disabled,
}: {
  value: WorkPanelTab;
  onChange: (tab: WorkPanelTab) => void;
  constructionRef: RefObject<HTMLButtonElement | null>;
  problemRef: RefObject<HTMLButtonElement | null>;
  solutionRef: RefObject<HTMLButtonElement | null>;
  solutionAvailable: boolean;
  disabled: boolean;
}) {
  const tabs = [
    { key: 'construction' as const, label: tr('Построение'), ref: constructionRef },
    { key: 'problem' as const, label: tr('Задача'), ref: problemRef },
    ...(solutionAvailable ? [{ key: 'solution' as const, label: tr('Решение'), ref: solutionRef }] : []),
  ];
  return (
    <nav className="work-panel__tabs" role="tablist" aria-label={tr('Рабочая панель')}>
      {tabs.map((tab, index) => (
        <button
          key={tab.key}
          ref={tab.ref}
          type="button"
          role="tab"
          id={`work-tab-${tab.key}`}
          aria-controls={`work-${tab.key}`}
          aria-selected={tab.key === value}
          tabIndex={tab.key === value ? 0 : -1}
          disabled={disabled}
          onClick={() => onChange(tab.key)}
          onKeyDown={(event) => {
            const next =
              event.key === 'ArrowRight'
                ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft'
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? tabs.length - 1
                      : null;
            if (next === null) return;
            event.preventDefault();
            onChange(tabs[next].key);
            tabs[next].ref.current?.focus();
          }}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
