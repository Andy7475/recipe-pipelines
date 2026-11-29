// Messages between the page and the worker. Everything here can be copied between threads.

import type { StepView } from "../editor/checker";
import type { Recipe } from "../runtime/recipe";

export interface WorkerRequest {
  id: number;
  recipe: Recipe;
  input: Uint8Array;
}

export interface WorkerResponse {
  id: number;
  views: StepView[];
}
