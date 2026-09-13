import {expect,it} from 'vitest';
import {parseExact} from './parse';
import {radMul,radToNumber} from './rad';
import {rat} from './rational';
import {exactValue,piValue,piValuePlain,piValueTex,rootSumValue,rootValue,valueInContextTex} from './format';
import {dimensionalEquationTex,dimensionalPlain,SYMBOL_SCALE} from './dimension';
import {printedArithmetic} from './printedArithmetic.testSupport';
import {dotCalculationTex,squaresSubstitutionTex} from '../solve/helpers';
it('the rendered power base contains the whole negative, fractional, additive or coefficient-radical value',()=>{
  const values=['0','1','-1','3','-3','√3','-√3','3√3','-3√3','3√3/2','1+√2','1-√2','(1+√2)/3'];
  for(const text of values){const value=parseExact(text),number=radToNumber(value);
    for(const source of [value,exactValue(value),rootValue(radMul(value,value)),text==='3√3'? '3\\sqrt{3}':exactValue(value)]){
      const expected=typeof source==='string'?number:'terms' in source?radToNumber(source):source.approx;
      for(const power of [2,3])expect(printedArithmetic(`${valueInContextTex(source,'power-base')}^{${power}}`)).toBeCloseTo(expected**power,9);
      expect(printedArithmetic(`2\\cdot ${valueInContextTex(source,'factor')}\\cdot 3`)).toBeCloseTo(6*expected,10);
      expect(printedArithmetic(`7-${valueInContextTex(source,'subtrahend')}`)).toBeCloseTo(7-expected,10);
    }
  }
  // Negative control: the old displayed norm genuinely denoted a different number.
  expect(printedArithmetic('3\\sqrt{3}^{2}')).toBeCloseTo(9);expect(printedArithmetic('(3\\sqrt{3})^{2}')).toBeCloseTo(27);
});
it('symbolic square-root products and sums retain precedence when they cannot flatten into Rad',()=>{
  for(const coefficient of [rat(1n),rat(2n),rat(-2n),rat(2n,3n)])for(const extra of [false,true]){
    const terms=[{coefficient,radicand:parseExact('1+√2')},...(extra?[{coefficient:rat(1n),radicand:parseExact('2+√3')}]:[])];
    const value=rootSumValue(terms);
    expect(printedArithmetic(`${valueInContextTex(value,'power-base')}^2`)).toBeCloseTo(value.approx**2,9);
    expect(printedArithmetic(`3\\cdot${valueInContextTex(value,'factor')}`)).toBeCloseTo(value.approx*3,9);
    expect(printedArithmetic(`7-${valueInContextTex(value,'subtrahend')}`)).toBeCloseTo(7-value.approx,9);
  }
});
it('each printed squared vector component agrees with independently squared coordinates',()=>{
  const values=['0','-2','3√3','-3√3','1+√2','1-√2','(1+√2)/3'];
  for(const x of values)for(const y of values)for(const z of ['√2','-1']){
    const vector={x:parseExact(x),y:parseExact(y),z:parseExact(z)};
    const expected=Object.values(vector).reduce((sum,v)=>sum+radToNumber(v)**2,0);
    expect(printedArithmetic(squaresSubstitutionTex(vector))).toBeCloseTo(expected,9);
  }
});
it('restored a powers multiply the whole exact coefficient, including sums already multiplied by pi',()=>{
  for(const coefficient of ['1+√2','1-√2','(1+√2)/3'])for(const pi of [false,true])for(const power of [1,2,3] as const){
    const value=exactValue(parseExact(coefficient)),tex=piValueTex(piValue(value,pi));
    const equation=dimensionalEquationTex(`d=${tex}`,power,SYMBOL_SCALE).split('=')[1];
    for(const a of [1/3,2,7])expect(printedArithmetic(equation,{a})).toBeCloseTo(value.approx*(pi?Math.PI:1)*a**power,8);
  }
  expect(piValuePlain(piValue(exactValue(parseExact('(1+√2)/3'))))).toBe('(1+√2)π/3');
  expect(piValueTex(piValue(exactValue(parseExact('(1+√2)/3'))))).toBe('\\dfrac{1+\\sqrt{2}}{3}\\pi');
  expect(dimensionalPlain('1+√2',1,SYMBOL_SCALE)).toBe('(1+√2)a');
  expect(dimensionalPlain('(1+√2)/3',2,SYMBOL_SCALE)).toBe('((1+√2)/3)a²');
});

it('wrapped scalar products preserve the whole additive expression and its sign',()=>{
  for(const x of ['-√2','3√3','1+√2','3-√2'])for(const y of ['-2√2','(1+√2)/3','-1']){
    const u={x:parseExact(x),y:parseExact(y),z:parseExact('2√2')},v={x:parseExact(y),y:parseExact(x),z:parseExact('-2√2')};
    const expected=radToNumber(u.x)*radToNumber(v.x)+radToNumber(u.y)*radToNumber(v.y)+radToNumber(u.z)*radToNumber(v.z);
    const layout=dotCalculationTex(u,v,parseExact('0')).replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}/g,'');
    expect(printedArithmetic(layout.split('=')[0])).toBeCloseTo(expected,9);
  }
});
