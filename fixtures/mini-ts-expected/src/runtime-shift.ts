export function clampPercent(value: number): number {
  const n = Number(value);
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}
