export type BayMapLayout = {
  normalizedBay: string;
  topBays: string[];
  bottomBays: string[];
  targetColIdx: number;
  targetSide: 'top' | 'bottom';
};

/**
 * Resolves a dynamic two-row bay window and target coordinates for parking/exit SVG maps.
 * Supports bays across rows A, B, C and numbers 01–10 (gracefully clamping larger numbers).
 */
export function resolveBayMapLayout(
  bayShort: string,
  cols: number,
): BayMapLayout {
  const cleaned = bayShort.trim().replace(/^BAY-/i, '').toUpperCase();
  const match = /^([A-Z])(\d{1,2})$/.exec(cleaned);
  const rowLetter = match ? match[1] : 'A';
  const num = match ? Math.max(1, Number(match[2])) : 2;
  const normalizedBay = `${rowLetter}${String(num).padStart(2, '0')}`;

  const startNum = num <= cols ? 1 : num <= 10 ? 10 - cols + 1 : num - cols + 1;
  const colNumbers = Array.from({ length: cols }, (_, idx) => startNum + idx);
  const targetColIdx = Math.max(0, colNumbers.indexOf(num));

  const topRow = rowLetter === 'C' ? 'B' : 'A';
  const bottomRow = rowLetter === 'C' ? 'C' : 'B';
  const targetSide: 'top' | 'bottom' =
    rowLetter === 'B' || rowLetter === 'C' ? 'bottom' : 'top';

  return {
    normalizedBay,
    topBays: colNumbers.map((n) => `${topRow}${String(n).padStart(2, '0')}`),
    bottomBays: colNumbers.map(
      (n) => `${bottomRow}${String(n).padStart(2, '0')}`,
    ),
    targetColIdx,
    targetSide,
  };
}
