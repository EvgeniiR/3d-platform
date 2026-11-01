/** A fixed selection action is separate from both task data and the scrollable tool choices. */
import { tr } from '../i18n/messages';
import { Button } from './atoms';
export function SelectionProperties({ selectedLabel, onInspect }: { selectedLabel: string | null; onInspect: () => void }) {
  return (
    <div className="selection-properties">
      <Button
        variant="ghost"
        disabled={!selectedLabel}
        onClick={onInspect}
        ariaLabel={selectedLabel ? tr('Свойства объекта: {{0}}', [selectedLabel]) : tr('Свойства объекта — объект не выбран')}
      >
        <span className="selection-properties__action">{tr('Свойства объекта')}</span>
        <span className="selection-properties__name">{selectedLabel ?? tr('Объект не выбран')}</span>
      </Button>
    </div>
  );
}
