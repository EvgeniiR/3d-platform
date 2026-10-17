import { useId, useState, type ReactNode } from 'react';
import { tr } from '../i18n/messages';
import type { AnswerDefinitions as Definitions } from '../solve/answerDefinitions';
import { Formula } from './atoms';
import './answerDefinitions.css';

interface Props {
  definitions?: Definitions;
  visible?: boolean;
  /** Opaque display revision: replacement closes the disclosure unless answer-follow is active. */
  revision?: object;
  preserveOpen?: boolean;
  /** Paper needs the complete answer without an interactive disclosure. */
  print?: boolean;
}

function Rows({ definitions }: { definitions: Definitions }): ReactNode {
  return definitions.blocks.map((block) => (
    <span className="answer-definitions__block" key={block.id}>
      {block.rows.map((row) => (
        <span className="answer-definitions__row" key={row.id}>
          <Formula tex={row.tex} block />
        </span>
      ))}
    </span>
  ));
}

function Disclosure({ definitions, revision = definitions, preserveOpen = false }: Props & { definitions: Definitions }): ReactNode {
  const id = useId();
  const [display, setDisplay] = useState({ revision, open: false });
  // Reset during rendering, so a replacement never commits old open state before an effect runs.
  if (display.revision !== revision) setDisplay({ revision, open: preserveOpen && display.open });
  const open = display.open && (preserveOpen || display.revision === revision);
  return (
    <span className="answer-definitions">
      <button
        type="button"
        className="btn answer-definitions__toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setDisplay({ revision, open: !open })}
      >
        {tr('Обозначения')}
      </button>
      <span id={id} hidden={!open} className="answer-definitions__rows">
        {open ? <Rows definitions={definitions} /> : null}
      </span>
    </span>
  );
}

/** Answer-only disclosure: no proof, solver, geometry or persistent state is read here. */
export function AnswerDefinitions({ definitions, visible = true, print = false, ...props }: Props): ReactNode {
  if (!visible || !definitions) return null;
  if (print)
    return (
      <span className="answer-definitions answer-definitions--print">
        <span className="answer-definitions__label">{tr('Обозначения')}</span>
        <Rows definitions={definitions} />
      </span>
    );
  return <Disclosure definitions={definitions} {...props} />;
}
