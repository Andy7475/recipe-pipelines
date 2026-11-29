// Runs the recipe in a Web Worker, so the page stays responsive while it runs.

import { checkRecipe } from "../editor/checker";
import type { WorkerRequest, WorkerResponse } from "./protocol";

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, recipe, input } = event.data;
  const response: WorkerResponse = { id, views: checkRecipe(recipe, input) };
  self.postMessage(response);
};
