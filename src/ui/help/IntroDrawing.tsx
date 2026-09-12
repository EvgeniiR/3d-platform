import { useId } from 'react';
import './introDrawing.css';

/** A parallel projection of one box: AB₁ belongs to the front rectangular face. */
export function IntroDrawing() {
  const titleId = useId();
  return <svg className="intro-drawing" viewBox="0 0 420 360" role="img" aria-labelledby={titleId}>
    <title id={titleId}>Прямоугольный параллелепипед с диагональю AB₁ боковой грани</title>
    <g transform="translate(10 18)" strokeLinejoin="round" strokeLinecap="round">
      <path d="M60 102 224 162 354 78 190 18Z" fill="#eaf0fb" />
      <path d="M224 162 354 78 354 208 224 292Z" fill="#dfe8f7" />
      <path d="M60 102 224 162 224 292 60 232Z" fill="#f3f6fc" />
      <path d="M60 232 190 148 354 208M190 148V18" fill="none" stroke="#8392ab" strokeWidth="1.7" strokeDasharray="7 7" />
      <path d="M60 232V102L190 18 354 78V208L224 292 60 232M60 102 224 162 354 78M224 162V292" fill="none" stroke="#3c537a" strokeWidth="2.2" />
      <path d="M60 232 224 162" fill="none" stroke="#e88b24" strokeWidth="4.5" />
      <g fill="#3c537a">{[[60,232],[224,292],[354,208],[190,148],[60,102],[224,162],[354,78],[190,18]].map(([cx,cy]) => <circle key={`${cx}:${cy}`} cx={cx} cy={cy} r="3.2" />)}</g>
      <g fill="#e88b24"><circle cx="60" cy="232" r="4.5" /><circle cx="224" cy="162" r="4.5" /></g>
      <g className="intro-drawing__labels" fill="#263c62" fontSize="16" fontWeight="600">
        <text x="37" y="246">A</text><text x="221" y="317">B</text><text x="366" y="214">C</text><text x="183" y="139">D</text>
        <text x="32" y="101">A<tspan baselineShift="sub" fontSize="11">1</tspan></text>
        <text x="214" y="148">B<tspan baselineShift="sub" fontSize="11">1</tspan></text>
        <text x="365" y="78">C<tspan baselineShift="sub" fontSize="11">1</tspan></text>
        <text x="181" y="3">D<tspan baselineShift="sub" fontSize="11">1</tspan></text>
      </g>
    </g>
  </svg>;
}
