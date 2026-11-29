// Runs the recipe in a Web Worker, so the page stays responsive while it runs.

import { stepErrorJson } from "../runtime/errors";
import type { Recipe } from "../runtime/recipe";
import { runSteps } from "../runtime/run";
import type { RunView, WorkerRequest } from "./protocol";

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, recipe, input } = event.data;
  self.postMessage({ id, view: run(recipe, input) });
};

function run(recipe: Recipe, input: Uint8Array): RunView {
  const outcome = runSteps(recipe, input);
  switch (outcome.kind) {
    case "done":
      return { kind: "done", value: outcome.value, failures: outcome.failures };
    case "stepFailed":
      return { kind: "stepFailed", error: stepErrorJson(outcome.error, outcome.step) };
    case "recipeFailed":
      throw new Error("the editor never runs a recipe file it cannot read");
  }
}
