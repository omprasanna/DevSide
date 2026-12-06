export type DiffLineType = 'equal' | 'add' | 'remove';

export interface DiffLine {
  type: DiffLineType;
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface DiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
  error?: string;
}

function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortObjectKeysDeep((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalizeJsonString(input: string): { text?: string; error?: string } {
  try {
    const parsed: unknown = JSON.parse(input);
    return { text: JSON.stringify(sortObjectKeysDeep(parsed), null, 2) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
}

/**
 * Computes a clean line-by-line LCS diff suitable for code snippets and JSON payloads.
 */
export function computeLineDiff(
  original: string,
  modified: string,
  options?: { normalizeJson?: boolean; ignoreWhitespace?: boolean },
): DiffResult {
  let leftText = original;
  let rightText = modified;

  if (options?.normalizeJson) {
    const leftNorm = canonicalizeJsonString(original);
    if (leftNorm.error) {
      return { lines: [], added: 0, removed: 0, unchanged: 0, error: `Original JSON: ${leftNorm.error}` };
    }
    const rightNorm = canonicalizeJsonString(modified);
    if (rightNorm.error) {
      return { lines: [], added: 0, removed: 0, unchanged: 0, error: `Modified JSON: ${rightNorm.error}` };
    }
    leftText = leftNorm.text!;
    rightText = rightNorm.text!;
  }

  const a = leftText === '' ? [] : leftText.replace(/\r\n/g, '\n').split('\n');
  const b = rightText === '' ? [] : rightText.replace(/\r\n/g, '\n').split('\n');

  const compare = (x: string, y: string) =>
    options?.ignoreWhitespace ? x.trim() === y.trim() : x === y;

  const m = a.length;
  const n = b.length;

  // Guard against excessive memory / UI lockup on huge payloads
  const MAX_CELLS = 2_000_000;
  if (m * n > MAX_CELLS) {
    return {
      lines: [],
      added: 0,
      removed: 0,
      unchanged: 0,
      error: `Inputs are too large to diff offline (${m} × ${n} lines exceeds limit). Try comparing smaller sections.`,
    };
  }

  // Build DP table for LCS
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (compare(a[i], b[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  while (i < m && j < n) {
    if (compare(a[i], b[j])) {
      lines.push({ type: 'equal', text: b[j], oldLine: i + 1, newLine: j + 1 });
      unchanged++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: 'remove', text: a[i], oldLine: i + 1 });
      removed++;
      i++;
    } else {
      lines.push({ type: 'add', text: b[j], newLine: j + 1 });
      added++;
      j++;
    }
  }

  while (i < m) {
    lines.push({ type: 'remove', text: a[i], oldLine: i + 1 });
    removed++;
    i++;
  }

  while (j < n) {
    lines.push({ type: 'add', text: b[j], newLine: j + 1 });
    added++;
    j++;
  }

  return { lines, added, removed, unchanged };
}
