/**
 * Computes the next horizontal card offset for a 1-card-at-a-time ratchet detent.
 */
export function findNextCarouselStop(
  cardOffsets: number[],
  currentScrollLeft: number,
  maxScrollLeft: number,
  direction: 'left' | 'right'
): number {
  const safeMax = Math.max(0, maxScrollLeft);
  if (cardOffsets.length === 0) {
    return direction === 'right' ? safeMax : 0;
  }

  const sorted = [...cardOffsets]
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);

  if (sorted.length === 0) {
    return direction === 'right' ? safeMax : 0;
  }

  const tolerance = 8;
  if (direction === 'right') {
    const next = sorted.find((pos) => pos > currentScrollLeft + tolerance);
    return Math.min(safeMax, next !== undefined ? next : safeMax);
  }

  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i] < currentScrollLeft - tolerance) {
      return Math.max(0, sorted[i]);
    }
  }
  return 0;
}
