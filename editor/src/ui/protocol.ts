// Messages between the page and the worker. Everything here can be copied between threads.

import type { ErrorJson } from "../runtime/errors";
import type { Recipe } from "../runtime/recipe";
import type { Failure, Value } from "../runtime/value";

export interface WorkerRequest {
  id: number;
  recipe: Recipe;
  input: Uint8Array;
}

export type RunView =
  | { kind: "done"; value: Value; failures: { step: number; failure: Failure }[] }
  | { kind: "stepFailed"; error: ErrorJson };

export interface WorkerResponse {
  id: number;
  view: RunView;
}
