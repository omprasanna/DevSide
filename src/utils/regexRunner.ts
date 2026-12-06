import {
  evaluateRegex,
  MAX_REGEX_INPUT_LENGTH,
  type RegexEvalResult,
  type RegexFlag,
} from './regex';
import type { RegexWorkerRequest, RegexWorkerResponse } from '../workers/regex.worker';

/** Patterns that exceed this are stopped so the UI never appears frozen. */
export const REGEX_EVALUATION_TIMEOUT_MS = 1000;

function fallbackResult(input: string, error: string): RegexEvalResult {
  return {
    valid: false,
    error,
    matches: [],
    segments: input ? [{ text: input, isMatch: false }] : [],
  };
}

export interface RegexEvaluation {
  promise: Promise<RegexEvalResult>;
  /** Stops the worker without resolving. Safe to call after completion. */
  cancel: () => void;
}

/**
 * Evaluates a regex on a dedicated worker. Catastrophic backtracking therefore
 * cannot lock the side panel: the worker is terminated on timeout and the user
 * gets an actionable error instead.
 *
 * A fresh worker is used per evaluation so a pattern that hangs cannot block or
 * corrupt later evaluations. Falls back to synchronous evaluation where workers
 * are unavailable (e.g. tests/Node).
 */
export function createRegexEvaluation(
  pattern: string,
  flags: RegexFlag[],
  input: string,
  timeoutMs = REGEX_EVALUATION_TIMEOUT_MS,
): RegexEvaluation {
  // Short-circuit trivial/oversized inputs before spawning & cloning into a worker.
  if (!pattern || input.length > MAX_REGEX_INPUT_LENGTH || typeof Worker === 'undefined') {
    return { promise: Promise.resolve(evaluateRegex(pattern, flags, input)), cancel: () => {} };
  }

  let worker: Worker;
  try {
    worker = new Worker(new URL('../workers/regex.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to start the regex worker in this context.';
    return { promise: Promise.resolve(fallbackResult(input, message)), cancel: () => {} };
  }

  let settled = false;
  let timer: number | undefined;

  const promise = new Promise<RegexEvalResult>((resolve) => {
    const finish = (result: RegexEvalResult) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      worker.terminate();
      resolve(result);
    };

    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => {
      const message = event.data;
      if (message.ok) {
        finish(message.result);
      } else {
        finish(fallbackResult(input, message.error));
      }
    };
    worker.onerror = () => {
      finish(fallbackResult(input, 'The regex engine could not evaluate this pattern.'));
    };
    worker.onmessageerror = () => {
      finish(fallbackResult(input, 'The regex engine returned an unreadable result.'));
    };

    timer = window.setTimeout(() => {
      finish(
        fallbackResult(
          input,
          `Pattern took longer than ${timeoutMs} ms and was stopped. Simplify the pattern or the test string.`,
        ),
      );
    }, timeoutMs);

    const request: RegexWorkerRequest = { id: 1, pattern, flags, input };
    worker.postMessage(request);
  });

  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      worker.terminate();
    },
  };
}
