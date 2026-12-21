export interface AddedLine {
  line: number;
  text: string;
}

export function splitLines(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const MAX_LCS_CELLS = 4_000_000;

/**
 * Lines present in `after` that were not present in `before`, with their 1-based line
 * numbers in `after`. Uses an LCS diff on the changed middle after trimming the common
 * prefix and suffix. Very large rewrites fall back to reporting every middle line as
 * added, which is the conservative direction for the anti-cheat scan.
 */
export function diffAddedLines(before: string, after: string): AddedLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const aMid = a.slice(prefix, a.length - suffix);
  const bMid = b.slice(prefix, b.length - suffix);
  if (bMid.length === 0) return [];
  if (aMid.length === 0) {
    return bMid.map((text, i) => ({ line: prefix + i + 1, text }));
  }
  if (aMid.length * bMid.length > MAX_LCS_CELLS) {
    return bMid.map((text, i) => ({ line: prefix + i + 1, text }));
  }
  const rows = aMid.length + 1;
  const cols = bMid.length + 1;
  const table: Uint32Array[] = Array.from({ length: rows }, () => new Uint32Array(cols));
  for (let i = aMid.length - 1; i >= 0; i -= 1) {
    const row = table[i] as Uint32Array;
    const next = table[i + 1] as Uint32Array;
    for (let j = bMid.length - 1; j >= 0; j -= 1) {
      row[j] =
        aMid[i] === bMid[j] ? (next[j + 1] as number) + 1 : Math.max(next[j] as number, row[j + 1] as number);
    }
  }
  const added: AddedLine[] = [];
  let i = 0;
  let j = 0;
  while (i < aMid.length && j < bMid.length) {
    if (aMid[i] === bMid[j]) {
      i += 1;
      j += 1;
    } else if ((table[i + 1]?.[j] as number) >= (table[i]?.[j + 1] as number)) {
      i += 1;
    } else {
      added.push({ line: prefix + j + 1, text: bMid[j] as string });
      j += 1;
    }
  }
  while (j < bMid.length) {
    added.push({ line: prefix + j + 1, text: bMid[j] as string });
    j += 1;
  }
  return added;
}
