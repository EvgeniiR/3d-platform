import type { ReactNode } from 'react';
import { VARIANTS_COUNT } from '../../app/document';
import { tr } from '../../i18n/messages';
import { Field, Segmented, Switch } from '../atoms';
import type { CardsPerPage } from '../ClassVariantSheets';
import type { ClassVariantDialog } from './useClassVariantDialog';

/** The number of variants and the print choices at the top of the dialog. */
export function OptionsBar({
  dialog,
  countErrorId,
  printReasonId,
  stage,
}: {
  dialog: ClassVariantDialog;
  countErrorId: string;
  printReasonId: string;
  stage: 'collection' | 'printing';
}): ReactNode {
  const { settings, countError, countText, countPrintReason, applySettings, changeCount } = dialog;
  return (
    <div className="class-variants__options">
      {stage === 'collection' ? (
        <div className="class-variants__count">
          <Field
            label={tr('Вариантов')}
            error={countError ? tr('Число от {{0}} до {{1}}', [VARIANTS_COUNT.min, VARIANTS_COUNT.max]) : null}
            errorId={countErrorId}
          >
            <input
              type="number"
              inputMode="numeric"
              aria-label={tr('Вариантов')}
              className={`text-input${countError ? ' is-invalid' : ''}`}
              min={VARIANTS_COUNT.min}
              max={VARIANTS_COUNT.max}
              step={1}
              value={countText}
              aria-invalid={countError || undefined}
              aria-describedby={[countErrorId, ...(countPrintReason ? [printReasonId] : [])].join(' ')}
              onChange={(event) => changeCount(event.target.value)}
            />
          </Field>
        </div>
      ) : (
        <>
          <Switch checked={settings.drawing} onChange={(drawing) => applySettings({ drawing })} label={tr('Чертёж в условии')} />
          <Switch checked={settings.nameLine} onChange={(nameLine) => applySettings({ nameLine })} label={tr('Строка для фамилии')} />
          <div className="class-variants__layout">
            <span className="field__label">{tr('На листе A4')}</span>
            <Segmented
              value={`${settings.perPage}` as `${CardsPerPage}`}
              onChange={(value) => applySettings({ perPage: Number(value) as CardsPerPage })}
              ariaLabel={tr('На листе A4')}
              options={[
                { value: '2', label: tr('2 карточки') },
                { value: '4', label: tr('4 карточки') },
              ]}
            />
          </div>
          <div className="class-variants__layout">
            <span className="field__label">{tr('Печатать')}</span>
            <Segmented
              value={settings.print}
              onChange={(print) => applySettings({ print })}
              ariaLabel={tr('Печатать')}
              options={[
                { value: 'both', label: tr('Карточки и ответы') },
                { value: 'cards', label: tr('Только карточки') },
                { value: 'answers', label: tr('Только ответы') },
              ]}
            />
          </div>
          <Switch
            checked={settings.decimals}
            onChange={(decimals) => applySettings({ decimals })}
            label={tr('Добавить приближённые значения к точным ответам')}
          />
        </>
      )}
    </div>
  );
}
