import { describe, expect, it } from 'vitest';
import { lesson, idOf } from '../coordinateBox.testSupport';
import { run } from '../../test/storeHarness';
import { NO_FIT_REQUEST, followsConstruction } from './framing';

describe('the camera following a coordinate construction', () => {
  it('names the points of the first-point card, the box and the radius vector, and nothing else', () => {
    expect(followsConstruction({ type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '2', z: '3' }, reveal: true })).toBe(true);
    expect(followsConstruction({ type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '2', z: '3' } })).toBe(false);
    expect(followsConstruction({ type: 'complete-coordinate-box', box: { kind: 'point', point: 'p' } })).toBe(true);
    expect(followsConstruction({ type: 'decompose-radius-vector', point: 'p' })).toBe(true);
    expect(followsConstruction({ type: 'fit-view' } as never)).toBe(false);
  });

  it('asks for a fit with the points a press created, each press as a new request', () => {
    const start = lesson([['M', ['3', '4', '5']]]);
    expect(start.fitRequest).toEqual(NO_FIT_REQUEST);
    const box = run(start, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(start, 'M') } });
    const made = box.scene.points.filter((point) => !start.scene.points.some((known) => known.id === point.id)).map((point) => point.id);
    expect(made.length).toBeGreaterThan(0);
    expect(box.fitRequest.token).toBe(start.fitRequest.token + 1);
    expect([...box.fitRequest.pointIds].sort()).toEqual([...made].sort());
  });

  it('asks for nothing when the press made no point, or the action is a plain edit', () => {
    const start = lesson([['M', ['3', '4', '5']]]);
    const box = run(start, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(start, 'M') } });
    const again = run(box, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(start, 'M') } });
    expect(again.fitRequest).toBe(box.fitRequest);
    const typed = run(start, { type: 'add-derived-point', def: { kind: 'coords', x: '9', y: '9', z: '9' }, name: 'N' });
    expect(typed.fitRequest).toBe(start.fitRequest);
  });

  it('the first-point card asks for it', () => {
    const start = lesson([]);
    const card = run(start, { type: 'add-derived-point', def: { kind: 'coords', x: '3', y: '4', z: '5' }, name: 'M', reveal: true });
    expect(card.fitRequest.token).toBe(1);
    expect(card.fitRequest.pointIds).toEqual([idOf(card, 'M')]);
  });
});
