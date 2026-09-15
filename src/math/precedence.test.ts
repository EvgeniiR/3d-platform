import {expect,it} from 'vitest';
import {parseExact} from './parse';
import {radMul,radSign,radToNumber} from './rad';
import {rat} from './rational';
import {exactValue,piValue,piValuePlain,piValueTex,radToTex,rootSumValue,rootValue,valueInContextTex} from './format';
import {dimensionalEquationTex,dimensionalPlain,SYMBOL_SCALE} from './dimension';
import {printedArithmetic} from './printedArithmetic.testSupport';
import {dotSubstitutionLines,squaresSubstitutionTex} from '../solve/helpers';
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

it('wrapped scalar products preserve the whole additive expression and its sign, under the name they are the value of',()=>{
  const name='\\vec{u} \\cdot \\vec{v}';
  for(const x of ['-√2','3√3','1+√2','3-√2'])for(const y of ['-2√2','(1+√2)/3','-1']){
    const u={x:parseExact(x),y:parseExact(y),z:parseExact('2√2')},v={x:parseExact(y),y:parseExact(x),z:parseExact('-2√2')};
    const expected=radToNumber(u.x)*radToNumber(v.x)+radToNumber(u.y)*radToNumber(v.y)+radToNumber(u.z)*radToNumber(v.z);
    const [substitution,value]=dotSubstitutionLines(name,u,v,parseExact('0'));
    // The products are what a named quantity equals, not an expression standing by itself:
    // the length lines beside them in the same step have always carried their left side.
    expect(substitution.startsWith(`\\begin{aligned}${name}={}&`)).toBe(true);
    expect(value).toBe(`${name}=0`);
    const layout=substitution.replace(/\\(?:begin|end)\{aligned\}|\\\\|&|\{\}/g,'');
    expect(printedArithmetic(layout.split('=').slice(1).join('='))).toBeCloseTo(expected,9);
  }
});

/*
 * A negative fraction is written the way it is written on the board.
 *
 * «−⅓» is one number, minus a third; `\dfrac{-1}{3}` is the division of −1 by 3, which
 * a class reads as an unfinished calculation rather than as the answer. The sign of a
 * value belongs in front of the bar — but only when the whole numerator carries it,
 * since −1 + √3 is not −(1 + √3). And a minus in front binds looser than a product or a
 * power, so wherever such a value stands as a factor, a subtrahend or a power base it
 * has to be bracketed: `a·−⅓` is no longer a formula.
 *
 * The defect lives in a range of numbers rather than in one of them, so the property is
 * swept over a grid of numerators, denominators and radicands instead of the arccos(−⅓)
 * that showed it.
 */
it('writes a negative value with the minus before the fraction bar, bracketed as a factor, subtrahend or power base',()=>{
  const grid:string[]=[];
  for(let numerator=-7;numerator<=7;numerator+=1)for(const denominator of [1,2,3,12])for(const radicand of [1,2,3,6])
    grid.push(`${numerator}/${denominator}*sqrt(${radicand})`);
  // Sums: the sign comes out only when every summand carries it.
  grid.push('(-1-√3)/2','(-1+√3)/2','(-5-2√3)/12','(5-2√3)/12','-1/3','-27√3/2');
  const close=(actual:number,expected:number,label:string):void=>{
    expect(Math.abs(actual-expected),label).toBeLessThan(1e-9*Math.max(1,Math.abs(expected)));
  };
  for(const text of grid){
    const value=parseExact(text),number=radToNumber(value),tex=radToTex(value);
    if(radSign(value)<0){
      expect(tex.startsWith('-'),`${text}: written as ${tex}, sign not in front`).toBe(true);
      expect(tex,`${text}: the minus stayed in the numerator`).not.toMatch(/\\dfrac\{\s*-/);
    }else{
      // A mixed numerator keeps its signs: −1 + √3 is positive and is not −(1 + √3).
      expect(tex.startsWith('-'),`${text}: written as ${tex}, a sign it does not have`).toBe(false);
    }
    close(printedArithmetic(tex),number,`${text} printed as ${tex}`);
    for(const source of [value,exactValue(value)]){
      close(printedArithmetic(`2\\cdot ${valueInContextTex(source,'factor')}\\cdot 3`),6*number,`${text} as a factor`);
      close(printedArithmetic(`7-${valueInContextTex(source,'subtrahend')}`),7-number,`${text} as a subtrahend`);
      for(const power of [2,3])close(printedArithmetic(`${valueInContextTex(source,'power-base')}^{${power}}`),number**power,`${text} as a power base`);
    }
  }
});
