export type RegexFlag = 'g' | 'i' | 'm' | 's' | 'u';

export const ALL_REGEX_FLAGS: RegexFlag[] = ['g', 'i', 'm', 's', 'u'];

export interface RegexPreset {
  id: string;
  label: string;
  pattern: string;
  flags: RegexFlag[];
  sample: string;
}

export const REGEX_PRESETS: RegexPreset[] = [
  {
    id: 'email',
    label: 'Email Address',
    pattern: '([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
    flags: ['g', 'i'],
    sample: 'Contact dev@example.com or support+ops@sub.domain.org for help.',
  },
  {
    id: 'url',
    label: 'URL (HTTP/HTTPS)',
    pattern: 'https?:\\/\\/[\\w.-]+(?:\\:[0-9]+)?(?:\\/[^\\s]*)?',
    flags: ['g', 'i'],
    sample: 'Docs: https://github.com/omprasanna/DevToolkit and http://localhost:5173/test?a=1',
  },
  {
    id: 'ipv4',
    label: 'IPv4 Address',
    pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\b',
    flags: ['g'],
    sample: 'Valid: 192.168.1.1, 10.0.0.254. Invalid: 999.10.0.1',
  },
  {
    id: 'uuid',
    label: 'UUID (v1–v5)',
    pattern: '\\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\b',
    flags: ['g', 'i'],
    sample: 'Request ID: 550e8400-e29b-41d4-a716-446655440000',
  },
  {
    id: 'hex',
    label: 'Hex Color',
    pattern: '#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b',
    flags: ['g'],
    sample: 'Palette: #0ea5e9, #1e293b, #fff, #6366f1cc',
  },
  {
    id: 'isodate',
    label: 'ISO Date (YYYY-MM-DD)',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])',
    flags: ['g'],
    sample: 'Release dates: 2026-12-05 and 2027-01-15 (not 2026-13-40).',
  },
];

export interface RegexMatchItem {
  matchIndex: number;
  value: string;
  start: number;
  end: number;
  groups: Array<string | undefined>;
  namedGroups: Record<string, string | undefined>;
}

export interface HighlightSegment {
  text: string;
  isMatch: boolean;
  matchIndex?: number;
}

export interface RegexEvalResult {
  valid: boolean;
  error?: string;
  matches: RegexMatchItem[];
  segments: HighlightSegment[];
  truncated?: boolean;
}

const MAX_MATCHES = 1000;

/**
 * Upper bound on the test string length. Keeping the live preview bounded stops
 * a huge paste (or a pathological pattern over a huge input) from monopolizing
 * the UI thread and the worker message channel.
 */
export const MAX_REGEX_INPUT_LENGTH = 100_000;

export function evaluateRegex(pattern: string, flags: RegexFlag[], input: string): RegexEvalResult {
  if (input.length > MAX_REGEX_INPUT_LENGTH) {
    return {
      valid: false,
      error: `Test string is too large: ${input.length.toLocaleString()} characters (limit ${MAX_REGEX_INPUT_LENGTH.toLocaleString()}).`,
      matches: [],
      segments: [{ text: input, isMatch: false }],
    };
  }

  if (!pattern) {
    return {
      valid: true,
      matches: [],
      segments: input ? [{ text: input, isMatch: false }] : [],
    };
  }

  const flagStr = Array.from(new Set(flags)).join('');
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, flagStr);
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid regular expression',
      matches: [],
      segments: input ? [{ text: input, isMatch: false }] : [],
    };
  }

  const matches: RegexMatchItem[] = [];
  let truncated = false;

  if (regex.global) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(input)) !== null) {
      if (matches.length >= MAX_MATCHES) {
        truncated = true;
        break;
      }
      const value = m[0];
      const start = m.index;
      const end = start + value.length;
      matches.push({
        matchIndex: matches.length,
        value,
        start,
        end,
        groups: m.slice(1),
        namedGroups: m.groups ? { ...m.groups } : {},
      });

      // Prevent infinite loop on zero-length matches
      if (value.length === 0) {
        if (regex.lastIndex >= input.length) break;
        regex.lastIndex += 1;
      }
    }
  } else {
    const m = regex.exec(input);
    if (m) {
      const value = m[0];
      const start = m.index;
      matches.push({
        matchIndex: 0,
        value,
        start,
        end: start + value.length,
        groups: m.slice(1),
        namedGroups: m.groups ? { ...m.groups } : {},
      });
    }
  }

  // Build non-overlapping highlight segments
  const segments: HighlightSegment[] = [];
  let cursor = 0;

  for (const item of matches) {
    if (item.start < cursor) continue;
    if (item.start > cursor) {
      segments.push({ text: input.slice(cursor, item.start), isMatch: false });
    }
    if (item.end > item.start) {
      segments.push({
        text: input.slice(item.start, item.end),
        isMatch: true,
        matchIndex: item.matchIndex,
      });
    }
    cursor = item.end;
  }

  if (cursor < input.length) {
    segments.push({ text: input.slice(cursor), isMatch: false });
  }

  return { valid: true, matches, segments, truncated };
}
