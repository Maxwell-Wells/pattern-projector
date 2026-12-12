/** Points (1/72 in) shown as millimetres, the unit sewists check joins in. */
export function pointsToMm(points: number): number {
  return (points * 25.4) / 72;
}

export function mmToPoints(mm: number): number {
  return (mm * 72) / 25.4;
}

export function formatPoints(points: number): string {
  const mm = pointsToMm(points);
  return `${mm.toFixed(Math.abs(mm) < 10 ? 1 : 0)} mm`;
}
