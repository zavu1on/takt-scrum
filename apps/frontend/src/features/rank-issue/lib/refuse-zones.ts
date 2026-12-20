import type { CollisionDetection } from '@dnd-kit/core';

/**
 * Wraps a collision detection so that nothing collides while the dragged point is inside one of
 * the zones. The drop there has no target, so the row goes back and no request is sent.
 * The point is the pointer, or the centre of the dragged rect for the keyboard.
 * @param zones Gives the rects of the zones that refuse the drop now, none when nothing is refused.
 */
export function refuseInsideZones(
  base: CollisionDetection,
  zones: () => Pick<DOMRect, 'top' | 'left' | 'right' | 'bottom'>[],
): CollisionDetection {
  return (args) => {
    const { pointerCoordinates, collisionRect } = args;
    const point = pointerCoordinates ?? {
      x: collisionRect.left + collisionRect.width / 2,
      y: collisionRect.top + collisionRect.height / 2,
    };
    const inside = zones().some(
      ({ top, left, right, bottom }) =>
        point.x >= left && point.x <= right && point.y >= top && point.y <= bottom,
    );
    return inside ? [] : base(args);
  };
}
