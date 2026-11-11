import { tr } from '../../i18n/messages';
import { useId } from 'react';
import './introDrawing.css';

/**
 * What the introduction leaves on the board: the section a teacher builds in it.
 *
 * One parallel projection of the box, drawn by hand in the drawing's own coordinates —
 * every place here is the projection of the place the lesson really builds. A is the near
 * bottom corner, M the middle of the edge BB₁, and the cut AM continued past M meets the
 * line of the edge A₁B₁ at N, outside the figure: the trace of the cutting plane. The line
 * D₁N drawn through it crosses the edge B₁C₁, and the section closes on that crossing —
 * which is exactly the order of the steps, so the card promises the picture the lesson ends
 * with rather than the first line of it.
 */
export function IntroDrawing() {
  const titleId = useId();
  return (
    <svg className="intro-drawing" viewBox="0 0 440 360" role="img" aria-labelledby={titleId}>
      <title id={titleId}>{tr('Прямоугольный параллелепипед с сечением AMD₁ и следом секущей плоскости через точку N')}</title>
      <g transform="translate(10 18)" strokeLinejoin="round" strokeLinecap="round">
        <path d="M60 102 224 162 354 78 190 18Z" className="intro-drawing__face-top" />
        <path d="M224 162 354 78 354 208 224 292Z" className="intro-drawing__face-side" />
        <path d="M60 102 224 162 224 292 60 232Z" className="intro-drawing__face-front" />
        <path
          d="M60 232 190 148 354 208M190 148V18"
          fill="none"
          className="intro-drawing__hidden"
          strokeWidth="1.7"
          strokeDasharray="7 7"
        />
        <path
          d="M60 232V102L190 18 354 78V208L224 292 60 232M60 102 224 162 354 78M224 162V292"
          fill="none"
          className="intro-drawing__edges"
          strokeWidth="2.2"
        />
        {/* The trace: the line D₁N, and the dashes that carry AM out to the same point. */}
        <path d="M190 18 388 222" fill="none" className="intro-drawing__trace" strokeWidth="3" />
        <path d="M224 227 388 222" fill="none" className="intro-drawing__trace" strokeWidth="2.6" strokeDasharray="8 7" />
        {/* The section itself: A, M, the crossing on B₁C₁, and D₁. */}
        <path d="M60 232 224 227 289 120 190 18Z" className="intro-drawing__section" fillOpacity="0.5" strokeWidth="3.4" />
        <g className="intro-drawing__vertices">
          {[
            [60, 232],
            [224, 292],
            [354, 208],
            [190, 148],
            [60, 102],
            [224, 162],
            [354, 78],
            [190, 18],
          ].map(([cx, cy]) => (
            <circle key={`${cx}:${cy}`} cx={cx} cy={cy} r="3.2" />
          ))}
        </g>
        <g className="intro-drawing__points">
          <circle cx="224" cy="227" r="4.5" />
          <circle cx="388" cy="222" r="4.5" />
        </g>
        <g className="intro-drawing__labels" fontSize="16" fontWeight="600">
          <text x="37" y="246">
            A
          </text>
          <text x="221" y="317">
            B
          </text>
          <text x="366" y="206">
            C
          </text>
          <text x="183" y="139">
            D
          </text>
          <text x="32" y="101">
            A
            <tspan baselineShift="sub" fontSize="11">
              1
            </tspan>
          </text>
          <text x="233" y="158">
            B
            <tspan baselineShift="sub" fontSize="11">
              1
            </tspan>
          </text>
          <text x="365" y="70">
            C
            <tspan baselineShift="sub" fontSize="11">
              1
            </tspan>
          </text>
          <text x="181" y="3">
            D
            <tspan baselineShift="sub" fontSize="11">
              1
            </tspan>
          </text>
        </g>
        <g className="intro-drawing__labels intro-drawing__labels--point" fontSize="16" fontWeight="700">
          <text x="232" y="248">
            M
          </text>
          <text x="392" y="242">
            N
          </text>
        </g>
      </g>
    </svg>
  );
}
