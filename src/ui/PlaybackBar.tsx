import { tr } from '../i18n/messages';
/**
 * The controls of a point played along its line, beside the drawing: one row of play and pause, one stop back and
 * forward and the close that puts the point back, and behind one control the three speeds, back-and-forth and
 * the points that leave a trace. Every control is a press of at least 40 px: at a board there is no keyboard and
 * no hover.
 *
 * The bar only shows and asks; the session, its stops and its rules are in `app/pointPlayback.ts`.
 */

import { type ReactNode, useState } from 'react';
import type { MeasureScale } from '../math/dimension';
import { displayName } from '../math/format';
import type { Rat } from '../math/rational';
import { axisLabel } from '../model/coordinateFrame';
import { PLAYBACK_STEPS } from '../model/pointPlayback';
import { nextStop, shareText, type PlaybackSession, type PlaybackSpeed } from '../app/pointPlayback';
import type { PointPlayback } from '../app/usePointPlayback';
import type { HiddenObjects } from '../app/visibility';
import { Button } from './atoms';
import { PointExploration } from './PointExploration';

const SPEEDS: readonly { speed: PlaybackSpeed; label: () => string }[] = [
  { speed: 0, label: () => tr('Медленно') },
  { speed: 1, label: () => tr('Обычно') },
  { speed: 2, label: () => tr('Быстро') },
];

/** A share as the textbook's ratio of two lengths: `1 : 3`, `2 : 1`. The direction is not in it. */
const ratioOf = (share: Rat): string => `${share.n < 0n ? -share.n : share.n} : ${share.d}`;

/**
 * Where the point stands, in the textbook's words: the coordinate on an axis, or the ratio of the distance from the
 * first point to the length of the segment, `AP : AB = 5 : 24`. Past the first point a ratio of lengths alone would
 * read the same on both sides of it, so the wording says which side.
 */
function placeWording(session: PlaybackSession): string {
  const point = session.scene.points.find((candidate) => candidate.id === session.plan.pointId);
  const share = shareText(session.share);
  if (!point) return share;
  const nameOf = (id: string) => displayName(session.scene.points.find((candidate) => candidate.id === id)?.name ?? '?');
  if (point.def.kind !== 'ratio' && point.def.kind !== 'on-line') return share;
  if (point.def.kind === 'on-line' && point.def.axis !== undefined) {
    return tr('Координата на оси {{0}}: {{1}}', [axisLabel(point.def.axis), share]);
  }
  const [a, b, name] = [nameOf(point.def.a), nameOf(point.def.b), displayName(point.name)];
  if (session.share.n === 0n) return tr('Точка {{0}} совпадает с {{1}}.', [name, a]);
  return session.share.n < 0n
    ? tr('{{0}}{{1}} : {{0}}{{2}} = {{3}}, точка {{1}} лежит за точкой {{0}}', [a, name, b, ratioOf(session.share)])
    : tr('{{0}}{{1}} : {{0}}{{2}} = {{3}}', [a, name, b, ratioOf(session.share)]);
}

const reducedMotion = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

interface PlaybackBarProps {
  playback: PointPlayback;
  scale: MeasureScale;
  hidden: Pick<HiddenObjects, 'points' | 'sections'>;
}

export function PlaybackBar(props: PlaybackBarProps): ReactNode {
  // Keep the teacher's speed and trace controls open across successive playbacks.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const { session } = props.playback;
  if (!session) return null;
  return (
    <PlaybackControls
      key={session.plan.pointId}
      {...props}
      session={session}
      optionsOpen={optionsOpen}
      toggleOptions={() => setOptionsOpen(!optionsOpen)}
    />
  );
}

function PlaybackControls({
  playback,
  session,
  scale,
  hidden,
  optionsOpen,
  toggleOptions,
}: PlaybackBarProps & {
  session: PlaybackSession;
  optionsOpen: boolean;
  toggleOptions: () => void;
}): ReactNode {
  const [exploring, setExploring] = useState(false);
  const canExplore = !hidden.points.has(session.plan.pointId);
  const measuring = canExplore && exploring;
  const position = placeWording(session);
  const name = displayName(session.scene.points.find((point) => point.id === session.plan.pointId)?.name ?? '?');
  // Motion the teacher did not ask for is not made: with the system asking for less of it, the bar steps and does not play.
  const steppingOnly = reducedMotion();
  return (
    <section
      className={measuring ? 'overlay-group playback-bar playback-bar--exploring' : 'overlay-group playback-bar'}
      aria-label={tr('Движение точки {{0}} по прямой', [name])}
      data-testid="point-playback"
    >
      <div className="playback-bar__row">
        <p className="playback-bar__place" role="status" aria-live="off" data-testid="point-playback-place">
          {position}
        </p>
        <Button
          variant="ghost"
          ariaLabel={tr('На шаг назад')}
          title={tr('На шаг назад')}
          disabled={nextStop(session, -1) === null}
          onClick={() => playback.step(-1)}
        >
          ◀
        </Button>
        {steppingOnly ? null : (
          <Button variant="primary" active={session.playing} onClick={playback.togglePlay}>
            {session.playing ? tr('Пауза') : tr('Пуск')}
          </Button>
        )}
        <Button
          variant="ghost"
          ariaLabel={tr('На шаг вперёд')}
          title={tr('На шаг вперёд')}
          disabled={nextStop(session, 1) === null}
          onClick={() => playback.step(1)}
        >
          ▶
        </Button>
        <Button variant="ghost" ariaExpanded={optionsOpen} onClick={toggleOptions}>
          {tr('Скорость и след')}
        </Button>
        {canExplore ? (
          <Button
            variant="ghost"
            ariaExpanded={exploring}
            onClick={() => {
              if (!exploring) playback.pause();
              setExploring(!exploring);
            }}
          >
            {tr('Измерения при движении')}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={playback.close}>
          {tr('Закрыть и вернуть точку')}
        </Button>
      </div>
      {optionsOpen ? (
        <>
          <div className="playback-bar__row" role="group" aria-label={tr('Скорость')}>
            {SPEEDS.map(({ speed, label }) => (
              <Button key={speed} variant="ghost" active={session.speed === speed} onClick={() => playback.setSpeed(speed)}>
                {label()}
              </Button>
            ))}
            <Button variant="ghost" active={session.loop} onClick={playback.toggleLoop}>
              {tr('Туда и обратно')}
            </Button>
          </div>
          {session.movers.length > 0 ? (
            <div className="playback-bar__row" role="group" aria-label={tr('Оставлять след')}>
              <span className="playback-bar__label">{tr('Оставлять след')}</span>
              {session.movers.map((mover) => (
                <Button
                  key={mover.id}
                  variant="ghost"
                  active={session.traced.includes(mover.id)}
                  ariaLabel={tr('Оставлять след точки {{0}}', [mover.name])}
                  onClick={() => playback.toggleTraceOf(mover.id)}
                >
                  {mover.name}
                </Button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {measuring ? (
        <PointExploration playback={playback} session={session} position={position} scale={scale} hidden={hidden} />
      ) : null}
      {session.traced.length > 0 ? (
        <p className="playback-bar__note hint hint--tight">
          {tr('След соединяет положения через 1/{{0}} пути; между ними кривая не строится.', [PLAYBACK_STEPS])}
        </p>
      ) : null}
    </section>
  );
}
