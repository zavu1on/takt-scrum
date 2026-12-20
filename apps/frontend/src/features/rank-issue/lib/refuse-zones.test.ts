import type { CollisionDetection } from '@dnd-kit/core';
import { refuseInsideZones } from './refuse-zones';

const backlogRow = { id: 'row' };
const base: CollisionDetection = () => [backlogRow] as never;
const zone = { top: 0, left: 0, right: 300, bottom: 100 };
const args = (x: number, y: number, pointer = true) =>
  ({
    pointerCoordinates: pointer ? { x, y } : null,
    collisionRect: { left: x - 10, top: y - 10, width: 20, height: 20 },
  }) as never;

describe('refuseInsideZones', () => {
  it('returns no collision while the pointer is inside a zone, though a row is closest', () => {
    expect(refuseInsideZones(base, () => [zone])(args(50, 50))).toEqual([]);
  });

  it('keeps the collisions of the base detection outside the zones', () => {
    expect(refuseInsideZones(base, () => [zone])(args(50, 200))).toEqual([backlogRow]);
  });

  it('keeps the collisions when no zone refuses the drop', () => {
    expect(refuseInsideZones(base, () => [])(args(50, 50))).toEqual([backlogRow]);
  });

  it('uses the centre of the dragged rect without a pointer', () => {
    expect(refuseInsideZones(base, () => [zone])(args(50, 50, false))).toEqual([]);
  });
});
