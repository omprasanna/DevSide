import { evaluateRegex, type RegexEvalResult, type RegexFlag } from '../utils/regex';

export interface RegexWorkerRequest {
  id: number;
  pattern: string;
  flags: RegexFlag[];
  input: string;
}

export type RegexWorkerResponse =
  | { id: number; ok: true; result: RegexEvalResult }
  | { id: number; ok: false; error: string };

// Avoid pulling the `webworker` lib into the DOM-typed side-panel project.
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RegexWorkerRequest>) => void) | null;
  postMessage: (message: RegexWorkerResponse) => void;
};

scope.onmessage = (event) => {
  const { id, pattern, flags, input } = event.data;
  try {
    scope.postMessage({ id, ok: true, result: evaluateRegex(pattern, flags, input) });
  } catch (error) {
    scope.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'Regex evaluation failed.',
    });
  }
};
