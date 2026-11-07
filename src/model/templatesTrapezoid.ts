import { tr } from '../i18n/messages';
import { cosDeg, sinDeg } from '../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radMulRat, radSign, radSqrt, radSub, type Rad } from '../math/rad';
import { rat } from '../math/rational';
import { v3, vAdd } from '../math/vec3';
import { divideOrRefuse, requirePositive, sqrtPositive, zero } from './templateGeometry';
import { vertices, type BuildContext, type TemplateDef } from './templateParams';

function dimensions(ctx: BuildContext): Record<string, Rad> {
  const ab = ctx.name('A') + ctx.name('B'),
    cd = ctx.name('C') + ctx.name('D');
  const a = requirePositive(ctx.value('a'), ab);
  const b = requirePositive(ctx.value('b'), cd);
  const h = requirePositive(ctx.value('h'), tr('Высота призмы'));
  const difference = radSub(a, b);
  if (radSign(difference) <= 0) throw new Error(tr('Основание {{0}} должно быть больше основания {{1}}.', [ab, cd]));
  const offset = radMulRat(difference, rat(1n, 2n));
  let k: Rad;
  switch (ctx.choice('baseGiven')) {
    case 'height':
      k = requirePositive(ctx.value('k'), tr('Высота трапеции'));
      break;
    case 'leg': {
      const leg = requirePositive(ctx.value('l'), tr('Боковая сторона трапеции'));
      if (radSign(radSub(leg, offset)) <= 0) {
        throw new Error(tr('Боковая сторона трапеции должна быть больше половины разности оснований.'));
      }
      // Divide by a known positive length before taking a root, so a shared
      // radical scale does not unnecessarily exceed the exact square-root domain.
      const ratio = divideOrRefuse(offset, leg, tr('Высота трапеции'));
      const root = radSqrt(radSub(RAD_ONE, radMul(ratio, ratio)));
      if (!root) throw new Error(tr('Высота трапеции не выражается в поддерживаемых точных радикалах.'));
      k = radMul(leg, root);
      break;
    }
    case 'angle': {
      const angle = rat(BigInt(ctx.choice('baseAngle')));
      const tangent = radDiv(sinDeg(angle), cosDeg(angle));
      if (!tangent) throw new Error(tr('Высота трапеции не выражается в поддерживаемых точных радикалах.'));
      k = radMul(offset, tangent);
      break;
    }
    default:
      throw new Error(tr('Неизвестный способ задания трапеции.'));
  }
  return { a, b, h, k };
}

/** A right prism over an isosceles trapezoid, with AB the longer parallel side. */
export const TRAPEZOID_PRISM: TemplateDef = {
  id: 'trapezoid-prism',
  title: tr('Прямая призма с равнобедренной трапецией в основании'),
  group: tr('Призмы и параллелепипеды'),
  note: tr('ABCDA₁B₁C₁D₁; AB ∥ CD, AB > CD, AD = BC. Боковые рёбра перпендикулярны основанию.'),
  noteFor: (name) =>
    tr('{{0}}; {{1}} ∥ {{2}}, {{1}} > {{2}}, {{3}} = {{4}}. Боковые рёбра перпендикулярны основанию.', [
      ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map(name).join(''),
      name('A') + name('B'),
      name('C') + name('D'),
      name('A') + name('D'),
      name('B') + name('C'),
    ]),
  params: [
    {
      key: 'baseGiven',
      label: tr('Трапеция задана'),
      kind: 'choice',
      role: 'givens',
      default: 'height',
      options: [
        { value: 'height', label: tr('Основаниями и высотой трапеции') },
        { value: 'leg', label: tr('Основаниями и боковой стороной') },
        { value: 'angle', label: tr('Основаниями и углом при большем основании') },
      ],
    },
    { key: 'a', label: 'AB', labelKind: 'notation' as const, labelFor: (name) => name('A') + name('B'), kind: 'expr', default: '6' },
    { key: 'b', label: 'CD', labelKind: 'notation' as const, labelFor: (name) => name('C') + name('D'), kind: 'expr', default: '2' },
    { key: 'k', label: tr('Высота трапеции'), kind: 'expr', default: '3', when: { baseGiven: ['height'] } },
    {
      key: 'l',
      label: 'AD = BC',
      labelKind: 'notation' as const,
      labelFor: (name) => `${name('A')}${name('D')} = ${name('B')}${name('C')}`,
      kind: 'expr',
      default: '4',
      when: { baseGiven: ['leg'] },
    },
    {
      key: 'baseAngle',
      label: '∠BAD',
      labelKind: 'notation' as const,
      labelFor: (name) => `∠${name('B')}${name('A')}${name('D')}`,
      kind: 'choice',
      default: '60',
      given: 'equals',
      when: { baseGiven: ['angle'] },
      options: ['30', '45', '60'].map((value) => ({ value, label: `${value}°` })),
    },
    { key: 'h', label: tr('Высота призмы'), kind: 'expr', default: '5' },
  ],
  resolveDimensions: dimensions,
  deriveChoice(key, ctx) {
    if (key !== 'baseAngle') return null;
    const { a, b, k } = dimensions(ctx);
    const offset = radMulRat(radSub(a, b), rat(1n, 2n));
    return (
      ['30', '45', '60'].find((value) => {
        const angle = rat(BigInt(value));
        return radEq(radMul(k, cosDeg(angle)), radMul(offset, sinDeg(angle)));
      }) ?? null
    );
  },
  deriveInput(key, ctx) {
    const current = dimensions(ctx);
    if (key in current) return current[key];
    if (key !== 'l') return null;
    const height = divideOrRefuse(current.k, current.a, tr('Высота трапеции'));
    const offset = radMulRat(
      radSub(RAD_ONE, divideOrRefuse(current.b, current.a, `${ctx.name('C')}${ctx.name('D')} / ${ctx.name('A')}${ctx.name('B')}`)),
      rat(1n, 2n),
    );
    return radMul(current.a, sqrtPositive(radAdd(radMul(height, height), radMul(offset, offset)), tr('Боковая сторона трапеции')));
  },
  build(ctx) {
    const { a, b, h, k } = dimensions(ctx);
    const offset = radMulRat(radSub(a, b), rat(1n, 2n));
    const base = [v3(zero(), zero(), zero()), v3(a, zero(), zero()), v3(radAdd(offset, b), k, zero()), v3(offset, k, zero())];
    const top = base.map((point) => vAdd(point, v3(zero(), zero(), h)));
    return { points: vertices(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'], [...base, ...top]) };
  },
};
