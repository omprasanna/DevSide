export interface JsonValidationResult {
  valid: boolean;
  data?: unknown;
  error?: string;
  line?: number;
  column?: number;
}

export const SAMPLE_JSON = JSON.stringify(
  {
    name: 'DevSide',
    version: '1.0.0',
    offline: true,
    browsers: ['Edge', 'Firefox', 'Chrome'],
    features: {
      json: { treeView: true, search: true },
      jwt: { verifySignature: false, relativeTime: true },
      inspector: { shadowDom: true, wcagContrast: true },
    },
    metrics: {
      telemetry: null,
      costInINR: 0,
    },
  },
  null,
  2,
);

/**
 * Computes 1-based line and column from a 0-based character offset.
 */
export function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      lastNewline = i;
    }
  }
  return { line, column: clamped - lastNewline };
}

/**
 * Extracts line/column info from JSON.parse SyntaxError across V8 (Chrome/Edge)
 * and SpiderMonkey (Firefox), with fallback scanning when engines omit positions.
 */
export function validateJson(input: string): JsonValidationResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { valid: false, error: 'Input is empty' };
  }

  try {
    const data: unknown = JSON.parse(input);
    return { valid: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON';

    // Modern V8 & SpiderMonkey format: "line X column Y"
    const lineColMatch = message.match(/line\s+(\d+)\s+column\s+(\d+)/i);
    if (lineColMatch) {
      return {
        valid: false,
        error: message,
        line: Number(lineColMatch[1]),
        column: Number(lineColMatch[2]),
      };
    }

    // Classic V8 format: "at position N"
    const posMatch = message.match(/position\s+(\d+)/i);
    if (posMatch) {
      const { line, column } = offsetToLineColumn(input, Number(posMatch[1]));
      return { valid: false, error: message, line, column };
    }

    // Fallback: locate end of input for unexpected EOF errors
    if (/unexpected end|end of data|end of json/i.test(message)) {
      const { line, column } = offsetToLineColumn(input, input.length);
      return { valid: false, error: message, line, column };
    }

    return { valid: false, error: message, line: 1, column: 1 };
  }
}

export function formatJson(input: string, spaces: 2 | 4 = 2): { output?: string; validation: JsonValidationResult } {
  const validation = validateJson(input);
  if (!validation.valid) {
    return { validation };
  }
  return {
    output: JSON.stringify(validation.data, null, spaces),
    validation,
  };
}

export function minifyJson(input: string): { output?: string; validation: JsonValidationResult } {
  const validation = validateJson(input);
  if (!validation.valid) {
    return { validation };
  }
  return {
    output: JSON.stringify(validation.data),
    validation,
  };
}

/**
 * Returns true if any key or primitive value inside `value` matches `query` (case-insensitive).
 */
export function matchesJsonQuery(key: string | null, value: unknown, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  if (key !== null && key.toLowerCase().includes(q)) {
    return true;
  }

  if (value === null) {
    return 'null'.includes(q);
  }

  if (typeof value !== 'object') {
    return String(value).toLowerCase().includes(q);
  }

  if (Array.isArray(value)) {
    return value.some((item, index) => matchesJsonQuery(String(index), item, q));
  }

  return Object.entries(value as Record<string, unknown>).some(([k, v]) =>
    matchesJsonQuery(k, v, q),
  );
}
