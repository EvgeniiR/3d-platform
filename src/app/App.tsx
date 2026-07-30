/** Сборка площадки: три колонки, общее состояние, автосохранение. */

import { type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { vApprox } from '../math/vec3';
import { computeFigure, faceBoundaryEdges, slotsToPoints, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/scene';
import type { RenderFigure } from '../scene/viewport';
import { solve } from '../solve/solvers';
import { getTaskSpec, type Cue, type SolveOutcome } from '../solve/types';
import { FigurePanel } from '../ui/FigurePanel';
import { HelpModal, LibraryModal } from '../ui/Modals';
import { ScenePanel } from '../ui/ScenePanel';
import { TaskPanel } from '../ui/TaskPanel';
import { Button, TextInput } from '../ui/atoms';
import {
  decodeStateFromHash,
  downloadJson,
  encodeStateToUrl,
  loadLocal,
  readSavedStateFile,
  saveLocal,
} from './persist';
import { createInitialState, reducer, toSavedState } from './store';

export function App(): ReactNode {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Восстановление работы: сначала ссылка, затем последняя сессия в браузере.
  useEffect(() => {
    const fromHash = decodeStateFromHash(location.hash);
    if (fromHash) {
      dispatch({ type: 'apply-saved', saved: fromHash });
      dispatch({ type: 'set-message', message: 'Задача открыта по ссылке' });
      return;
    }
    const local = loadLocal();
    if (local) dispatch({ type: 'apply-saved', saved: local });
  }, []);

  const resolved = useMemo(() => resolveScene(state.scene), [state.scene]);
  const geometry = useMemo(() => computeFigure(state.scene, resolved), [state.scene, resolved]);
  const points = useMemo(() => toSolvePoints(geometry), [geometry]);

  useEffect(() => {
    saveLocal(toSavedState(state));
  }, [state]);

  useEffect(() => {
    if (!state.message) return undefined;
    const timer = setTimeout(() => dispatch({ type: 'set-message', message: null }), 4000);
    return () => clearTimeout(timer);
  }, [state.message]);

  const figure = useMemo<RenderFigure>(() => {
    const validIds = new Set(geometry.points.map((p) => p.id));
    const positionById = new Map(geometry.points.map((p) => [p.id, vApprox(p.position)]));
    const at = (id: string) => positionById.get(id) as [number, number, number];

    const segments = state.scene.segments
      .filter((s) => validIds.has(s.a) && validIds.has(s.b))
      .map((s) => ({ id: s.id, kind: s.kind, aId: s.a, bId: s.b, a: at(s.a), b: at(s.b) }));

    // У фигуры, набранной вручную, рёбер в модели нет — рисуем каркас по граням.
    if (geometry.facesSource === 'hull') {
      const known = new Set(segments.map((s) => (s.aId < s.bId ? `${s.aId}|${s.bId}` : `${s.bId}|${s.aId}`)));
      for (const [a, b] of faceBoundaryEdges(geometry.faces)) {
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (known.has(key)) continue;
        segments.push({ id: `hull-${key}`, kind: 'edge' as const, aId: a, bId: b, a: at(a), b: at(b) });
      }
    }

    return {
      points: geometry.points.map((p) => ({ id: p.id, name: p.name, role: p.role, xyz: at(p.id) })),
      segments,
      faces: geometry.faces.map((face) => ({
        ids: face.ids,
        corners: face.positions.map((position) => vApprox(position)),
      })),
    };
  }, [geometry, state.scene.segments]);

  const outcome = useMemo<SolveOutcome | null>(() => {
    if (!state.solved) return null;
    const { slots } = slotsToPoints(state.slots, points);
    return solve(state.taskKind, {
      slots,
      faces: geometry.faces.map((face) => face.positions),
      allPoints: points,
    });
  }, [state.solved, state.slots, state.taskKind, points, geometry]);

  const solution = outcome?.ok ? outcome.solution : null;

  const cues = useMemo<readonly Cue[]>(() => {
    if (!solution) return [];
    if (state.revealed === 0) return solution.cues;
    if (state.activeStep === null) return solution.cues;
    return solution.steps[state.activeStep]?.cues ?? solution.cues;
  }, [solution, state.activeStep, state.revealed]);

  const selection = useMemo(() => {
    const ids = Object.values(state.slots).flat();
    if (state.pendingSegmentStart) ids.push(state.pendingSegmentStart);
    return [...new Set(ids)];
  }, [state.slots, state.pendingSegmentStart]);

  const spec = getTaskSpec(state.taskKind);
  const activeSlotSpec = spec.slots.find((slot) => slot.key === state.activeSlot);
  const nameOf = (id: string) => points.find((p) => p.id === id)?.name ?? '?';

  const status: ReactNode = (() => {
    if (resolved.errors.length > 0) {
      return (
        <span className="status status--error">
          Ошибка в координатах точки {resolved.errors[0].name}: {resolved.errors[0].message}
        </span>
      );
    }
    if (state.mode === 'points') {
      return (
        <span className="status">
          Щёлкните по грани, чтобы поставить на ней точку{state.faceSnap ? '' : ' (привязка выключена)'}
        </span>
      );
    }
    if (state.mode === 'draw') {
      return state.pendingSegmentStart ? (
        <span className="status status--action">
          Начало отрезка — точка {nameOf(state.pendingSegmentStart)}: укажите второй конец щелчком или координатами
        </span>
      ) : (
        <span className="status">Режим построения отрезков: щёлкните по двум точкам или по грани</span>
      );
    }
    if (activeSlotSpec) {
      const chosen = state.slots[state.activeSlot ?? '']?.length ?? 0;
      if (chosen < activeSlotSpec.count) {
        return (
          <span className="status status--action">
            Указывайте точки: {activeSlotSpec.label.toLowerCase()} ({chosen} из {activeSlotSpec.count})
          </span>
        );
      }
    }
    return <span className="status">Условие заполнено — нажмите «Решить» в правой колонке</span>;
  })();

  const openFile = async (file: File) => {
    try {
      const saved = await readSavedStateFile(file);
      dispatch({ type: 'apply-saved', saved });
      dispatch({ type: 'set-message', message: `Открыто: ${saved.scene.title}` });
    } catch (error) {
      dispatch({
        type: 'set-message',
        message: error instanceof Error ? error.message : 'Не удалось открыть файл',
      });
    }
  };

  const copyLink = async () => {
    const url = encodeStateToUrl(toSavedState(state));
    // На встроенной странице адрес менять нельзя — тогда остаётся только буфер обмена.
    let addressUpdated = true;
    try {
      history.replaceState(null, '', url);
    } catch {
      addressUpdated = false;
    }
    try {
      await navigator.clipboard.writeText(url);
      dispatch({ type: 'set-message', message: 'Ссылка на задачу скопирована' });
    } catch {
      dispatch({
        type: 'set-message',
        message: addressUpdated
          ? 'Ссылка в адресной строке — скопируйте её вручную'
          : 'Не удалось скопировать ссылку. Сохраните задачу в файл',
      });
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__title">Координатно-векторный метод</span>
          <span className="topbar__subtitle">стереометрия, 10–11 класс</span>
        </div>

        <div className="topbar__scene">
          <TextInput
            value={state.scene.title}
            onChange={(title) => dispatch({ type: 'set-scene-title', title })}
            ariaLabel="Название задачи"
          />
        </div>

        <div className="topbar__actions">
          <Button variant="primary" onClick={() => setLibraryOpen(true)}>
            Задачник
          </Button>
          <Button onClick={() => downloadJson(toSavedState(state), state.scene.title || 'задача')}>Сохранить</Button>
          <Button onClick={() => fileInputRef.current?.click()}>Открыть</Button>
          <Button onClick={copyLink}>Ссылка</Button>
          <Button variant="ghost" onClick={() => setHelpOpen(true)}>
            Справка
          </Button>
        </div>
      </header>

      {state.message ? <div className="toast">{state.message}</div> : null}

      <main className={`workspace${leftOpen ? '' : ' workspace--left-closed'}${rightOpen ? '' : ' workspace--right-closed'}`}>
        {leftOpen ? (
          <aside className="column column--left">
            <div className="column__head">
              <span>Фигура</span>
              <button type="button" className="column__collapse" onClick={() => setLeftOpen(false)} title="Свернуть колонку">
                ‹
              </button>
            </div>
            <div className="column__scroll">
              <FigurePanel state={state} resolved={resolved} facesNote={geometry.facesWarning} dispatch={dispatch} />
            </div>
          </aside>
        ) : (
          <button type="button" className="column-stub" onClick={() => setLeftOpen(true)} title="Показать колонку «Фигура»">
            Фигура ›
          </button>
        )}

        <section className="column column--center">
          <ScenePanel
            figure={figure}
            cues={cues}
            selection={selection}
            flags={state.flags}
            refitToken={state.refitToken}
            mode={state.mode}
            faceSnap={state.faceSnap}
            awaitingSegmentEnd={state.mode === 'draw' && state.pendingSegmentStart !== null}
            status={status}
            onPickPoint={(id) => dispatch({ type: 'pick-point', id })}
            onPickSegment={(ids) => dispatch({ type: 'pick-segment', ids })}
            onPickFace={(ids, hit) => dispatch({ type: 'pick-face', ids, hit })}
            onModeChange={(mode) => dispatch({ type: 'set-mode', mode })}
            onFaceSnapChange={(value) => dispatch({ type: 'set-face-snap', value })}
            onFinishSegmentAt={(x, y, z) => dispatch({ type: 'finish-segment-at', x, y, z })}
            onFlagChange={(key, value) => dispatch({ type: 'set-flag', key, value })}
          />
        </section>

        {rightOpen ? (
          <aside className="column column--right">
            <div className="column__head">
              <span>Задача и решение</span>
              <button type="button" className="column__collapse" onClick={() => setRightOpen(false)} title="Свернуть колонку">
                ›
              </button>
            </div>
            <div className="column__scroll">
              <TaskPanel state={state} points={points} outcome={outcome} dispatch={dispatch} />
            </div>
          </aside>
        ) : (
          <button type="button" className="column-stub" onClick={() => setRightOpen(true)} title="Показать колонку «Задача»">
            ‹ Задача
          </button>
        )}
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openFile(file);
          event.target.value = '';
        }}
      />

      {libraryOpen ? (
        <LibraryModal
          onClose={() => setLibraryOpen(false)}
          currentId={state.libraryTaskId}
          onPick={(task) => dispatch({ type: 'load-library-task', task })}
        />
      ) : null}
      {helpOpen ? <HelpModal onClose={() => setHelpOpen(false)} /> : null}
    </div>
  );
}
