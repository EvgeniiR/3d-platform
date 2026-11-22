import { useMemo, type CSSProperties } from 'react';
import { unfoldFigure, spaceToFlat, type Pt2 } from '../../geometry/unfold';
import { tr } from '../../i18n/messages';
import { dimensionalPlain, type MeasureScale } from '../../math/dimension';
import { rootValue } from '../../math/format';
import { vApprox, vLenSq, vSub, type V3 } from '../../math/vec3';
import type { FigureFace } from '../../model/figure';
import { faceName, pointName } from '../../model/sceneNames';
import { sameSet } from '../../model/definitions';
import type { SurfaceRouteDef, SurfaceRouteGeometry } from '../../model/surfaceRoute';
import type { Scene } from '../../model/types';
import { cssColor, segmentColor } from '../../scene/palette';
import { MeasureReveal, PanelDisclosure } from './panelParts';
import './surfaceRoute.css';

interface SurfaceRouteDetailsProps {
  id: string;
  def: SurfaceRouteDef;
  route: SurfaceRouteGeometry;
  scene: Scene;
  scale: MeasureScale;
  faces: readonly FigureFace[];
  from: V3;
  at: V3;
  to: V3;
}

export function SurfaceRouteDetails(props: SurfaceRouteDetailsProps) {
  const { route, scale, from, to } = props;
  return (
    <>
      {route.contact === 'along-edge' ? (
        <p className="hint">{tr('Оба конца лежат на общем ребре. Отмечена середина маршрута вдоль ребра.')}</p>
      ) : route.contact === 'endpoint' ? (
        <p className="hint">{tr('Один конец лежит на общем ребре. Он же служит точкой перехода.')}</p>
      ) : null}
      <PanelDisclosure title={tr('Показать развёртку маршрута')}>
        <SurfaceRouteNet {...props} />
      </PanelDisclosure>
      <MeasureReveal
        showLabel={tr('Показать длину маршрута')}
        hideLabel={tr('Скрыть длину маршрута')}
        measurements={[
          { label: tr('Длина маршрута по двум граням'), value: dimensionalPlain(rootValue(route.lengthSq).plain, 1, scale) },
          {
            label: tr('Расстояние между концами в пространстве'),
            value: dimensionalPlain(rootValue(vLenSq(vSub(to, from))).plain, 1, scale),
          },
        ]}
      />
    </>
  );
}

function SurfaceRouteNet({ id, def, route, scene, faces, from, at, to }: SurfaceRouteDetailsProps) {
  const first = faces.find((face) => sameSet(face.ids, def.firstFace));
  const second = faces.find((face) => sameSet(face.ids, def.secondFace));
  // Only the two chosen faces enter this diagram, so the common edge cannot be cut.
  // Every marked position comes from the exact model; the net just places the marks.
  const net = useMemo(
    () =>
      first && second
        ? unfoldFigure(
            [first, second].map((face) => ({ ids: face.ids, corners: face.positions.map(vApprox) })),
            { root: 0 },
          )
        : null,
    [first, second],
  );
  if (!net || net.faces.length !== 2) return null;
  const [firstFlat, secondFlat] = net.faces;
  const start = spaceToFlat(firstFlat, vApprox(from));
  const end = spaceToFlat(secondFlat, vApprox(to));
  const crossing = spaceToFlat(firstFlat, vApprox(at));
  if (!start || !end || !crossing) return null;
  const hinge = route.hinge.map((key) => firstFlat.flat[firstFlat.ids.indexOf(key)]);
  const [lo, hi] = [net.bounds.min, net.bounds.max];
  const width = hi[0] - lo[0];
  const height = hi[1] - lo[1];
  const pad = Math.max(width, height) * 0.16;
  const svgPoint = ([x, y]: Pt2) => `${x},${-y}`;
  const points = (items: readonly Pt2[]) => items.map(svgPoint).join(' ');
  const sameSpot = (a: Pt2, b: Pt2) => Math.hypot(a[0] - b[0], a[1] - b[1]) < pad * 1e-5;
  const pathMarks = [
    { key: def.from, at: start, label: pointName(scene, def.from) },
    ...(!sameSpot(start, crossing) && !sameSpot(end, crossing) ? [{ key: id, at: crossing, label: pointName(scene, id) }] : []),
    ...(!sameSpot(start, end) ? [{ key: def.to, at: end, label: pointName(scene, def.to) }] : []),
  ];

  return (
    <svg
      className="surface-route-net"
      style={{ '--surface-route-ink': cssColor(segmentColor('drawn', 'water')) } as CSSProperties}
      data-testid="surface-route-net"
      role="img"
      aria-label={tr('Развёртка двух граней с маршрутом')}
      viewBox={`${lo[0] - pad} ${-hi[1] - pad} ${width + 2 * pad} ${height + 2 * pad}`}
    >
      {net.faces.map((face) => (
        <polygon
          key={face.ids.join('|')}
          points={points(face.flat)}
          className="surface-route-net__face"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <polyline points={points(hinge)} className="surface-route-net__hinge" vectorEffect="non-scaling-stroke" />
      <polyline
        data-testid="surface-route-net-path"
        points={points([start, crossing, end])}
        className="surface-route-net__path"
        vectorEffect="non-scaling-stroke"
      />
      {pathMarks.map((mark) => (
        <g key={mark.key}>
          <circle cx={mark.at[0]} cy={-mark.at[1]} r={pad * 0.085} className="surface-route-net__point" />
          <text x={mark.at[0]} y={-mark.at[1] - pad * 0.18} fontSize={pad * 0.5} textAnchor="middle">
            {mark.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
