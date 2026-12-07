import { formatRelativeSeconds } from './jwt';

export interface EpochConversionResult {
  valid: boolean;
  error?: string;
  detectedUnit?: 'seconds' | 'milliseconds';
  seconds?: number;
  milliseconds?: number;
  iso?: string;
  utc?: string;
  local?: string;
  relative?: string;
}

export function convertEpochInput(raw: string, nowMs: number = Date.now()): EpochConversionResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a Unix timestamp or date string.' };
  }

  // Pure integer (positive or negative)
  if (/^-?\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    if (!Number.isSafeInteger(num)) {
      return { valid: false, error: 'Timestamp is out of safe integer range.' };
    }
    const isMs = Math.abs(num) >= 1e11;
    const ms = isMs ? num : num * 1000;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) {
      return { valid: false, error: 'Invalid Unix timestamp.' };
    }
    const sec = Math.floor(ms / 1000);
    return {
      valid: true,
      detectedUnit: isMs ? 'milliseconds' : 'seconds',
      seconds: sec,
      milliseconds: ms,
      iso: date.toISOString(),
      utc: date.toUTCString(),
      local: date.toLocaleString(),
      relative: formatRelativeSeconds(sec, Math.floor(nowMs / 1000)),
    };
  }

  // Otherwise try parsing as ISO / human date string
  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    return { valid: false, error: 'Could not parse as Unix timestamp or valid date string.' };
  }
  const date = new Date(parsedMs);
  const sec = Math.floor(parsedMs / 1000);
  return {
    valid: true,
    detectedUnit: 'milliseconds',
    seconds: sec,
    milliseconds: parsedMs,
    iso: date.toISOString(),
    utc: date.toUTCString(),
    local: date.toLocaleString(),
    relative: formatRelativeSeconds(sec, Math.floor(nowMs / 1000)),
  };
}

export interface CronParseResult {
  valid: boolean;
  error?: string;
  description?: string;
  nextRuns?: string[];
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DOW_NAMES: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

const DOW_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_LABELS = [
  '', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function parseCronField(
  field: string,
  min: number,
  max: number,
  nameMap?: Record<string, number>,
): { values?: Set<number>; error?: string } {
  const values = new Set<number>();
  const normalized = field.toLowerCase();
  const parts = normalized.split(',');

  const parseAtom = (token: string): number | null => {
    if (nameMap && Object.prototype.hasOwnProperty.call(nameMap, token)) {
      return nameMap[token];
    }
    if (!/^\d+$/.test(token)) return null;
    const n = Number(token);
    // Allow 7 as Sunday in day-of-week
    if (max === 6 && n === 7) return 0;
    if (n < min || n > max) return null;
    return n;
  };

  const parseRangeAtom = (token: string): number | null => {
    if (nameMap && Object.prototype.hasOwnProperty.call(nameMap, token)) {
      return nameMap[token];
    }
    if (!/^\d+$/.test(token)) return null;
    const n = Number(token);
    // Keep the raw `7` endpoint so `0-7`/`1-7` expand across the full week
    // instead of collapsing both endpoints to Sunday before the range runs.
    const upper = max === 6 ? 7 : max;
    if (n < min || n > upper) return null;
    return n;
  };

  for (const part of parts) {
    if (!part) return { error: `Empty segment in "${field}"` };
    const [rangePart, stepPart, extra] = part.split('/');
    if (extra !== undefined) return { error: `Invalid step syntax in "${part}"` };

    let step = 1;
    if (stepPart !== undefined) {
      if (!/^\d+$/.test(stepPart) || Number(stepPart) <= 0) {
        return { error: `Invalid step "${stepPart}" in "${part}"` };
      }
      step = Number(stepPart);
    }

    if (rangePart === '*') {
      for (let v = min; v <= max; v += step) {
        values.add(v);
      }
      continue;
    }

    if (rangePart.includes('-')) {
      const [startRaw, endRaw, extraDash] = rangePart.split('-');
      if (extraDash !== undefined) return { error: `Invalid range "${rangePart}"` };
      const start = parseRangeAtom(startRaw);
      const end = parseRangeAtom(endRaw);
      if (start === null || end === null) {
        return { error: `Invalid range "${rangePart}" (allowed ${min}–${max})` };
      }
      // Sunday spellings (`0`, `7`, `sun`) all normalize to 0 in the final
      // value set, but the raw 7 endpoint is preserved here so `0-7` covers
      // the whole week. Day-of-week ranges may still wrap across Sunday
      // (e.g. FRI-SUN 5-7), so extend the bound by one week when needed.
      const endBound = max === 6 && start > end ? end + 7 : end;
      if (start > endBound) {
        return { error: `Invalid range "${rangePart}" (allowed ${min}–${max})` };
      }
      for (let v = start; v <= endBound; v += step) {
        values.add(max === 6 ? v % 7 : v);
      }
      continue;
    }

    const single = parseAtom(rangePart);
    if (single === null) {
      return { error: `Invalid value "${rangePart}" (allowed ${min}–${max})` };
    }
    if (stepPart !== undefined) {
      for (let v = single; v <= max; v += step) {
        values.add(v);
      }
    } else {
      values.add(single);
    }
  }

  return { values };
}

function describeField(
  raw: string,
  unit: string,
  formatter?: (n: number) => string,
): string {
  if (raw === '*') return `every ${unit}`;
  if (raw.startsWith('*/')) return `every ${raw.slice(2)} ${unit}s`;
  if (formatter) {
    return raw
      .split(',')
      .map((part) => {
        if (/^\d+$/.test(part)) return formatter(Number(part));
        return part.toUpperCase();
      })
      .join(', ');
  }
  return raw;
}

export function parseCronExpression(
  expression: string,
  fromDate: Date = new Date(),
  count = 5,
): CronParseResult {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a 5-field cron expression (min hour dom month dow).' };
  }

  const fields = trimmed.split(/\s+/);
  if (fields.length !== 5) {
    return {
      valid: false,
      error: `Expected 5 space-separated fields (minute hour day month weekday), got ${fields.length}.`,
    };
  }

  const [minF, hourF, domF, monF, dowF] = fields;
  const mins = parseCronField(minF, 0, 59);
  if (mins.error) return { valid: false, error: `Minute: ${mins.error}` };
  const hours = parseCronField(hourF, 0, 23);
  if (hours.error) return { valid: false, error: `Hour: ${hours.error}` };
  const doms = parseCronField(domF, 1, 31);
  if (doms.error) return { valid: false, error: `Day of month: ${doms.error}` };
  const mons = parseCronField(monF, 1, 12, MONTH_NAMES);
  if (mons.error) return { valid: false, error: `Month: ${mons.error}` };
  const dows = parseCronField(dowF, 0, 6, DOW_NAMES);
  if (dows.error) return { valid: false, error: `Day of week: ${dows.error}` };

  // Build concise human-readable description
  const pieces: string[] = [];
  if (minF === '*' && hourF === '*') {
    pieces.push('Every minute');
  } else if (minF.startsWith('*/') && hourF === '*') {
    pieces.push(`Every ${minF.slice(2)} minutes`);
  } else if (/^\d+$/.test(minF) && /^\d+$/.test(hourF)) {
    pieces.push(`At ${hourF.padStart(2, '0')}:${minF.padStart(2, '0')}`);
  } else {
    pieces.push(`Minute ${describeField(minF, 'minute')}, hour ${describeField(hourF, 'hour')}`);
  }

  if (domF !== '*') pieces.push(`on day ${describeField(domF, 'day')} of the month`);
  if (monF !== '*') {
    pieces.push(`in ${describeField(monF, 'month', (m) => MONTH_LABELS[m] ?? String(m))}`);
  }
  if (dowF !== '*') {
    pieces.push(`on ${describeField(dowF, 'weekday', (d) => DOW_LABELS[d % 7] ?? String(d))}`);
  }

  // Compute next N occurrences (bounded search up to 2 years to stay instant offline)
  const nextRuns: string[] = [];
  const cursor = new Date(fromDate.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const domWildcard = domF === '*';
  const dowWildcard = dowF === '*';
  const maxIterations = 60 * 24 * 366 * 2; // 2 years in minutes (skipping non-matching days fast)

  let safety = 0;
  while (nextRuns.length < count && safety < maxIterations) {
    safety++;
    const month = cursor.getMonth() + 1;
    if (!mons.values!.has(month)) {
      cursor.setMonth(cursor.getMonth() + 1, 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    const domMatch = doms.values!.has(cursor.getDate());
    const dowMatch = dows.values!.has(cursor.getDay());
    const dayMatches =
      domWildcard && dowWildcard
        ? true
        : domWildcard
          ? dowMatch
          : dowWildcard
            ? domMatch
            : domMatch || dowMatch;

    if (!dayMatches) {
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    if (!hours.values!.has(cursor.getHours())) {
      cursor.setHours(cursor.getHours() + 1, 0, 0, 0);
      continue;
    }

    if (!mins.values!.has(cursor.getMinutes())) {
      cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
      continue;
    }

    nextRuns.push(cursor.toLocaleString());
    cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
  }

  return {
    valid: true,
    description: pieces.join(' '),
    nextRuns,
  };
}
