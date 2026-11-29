// Running a whole recipe.

import { RecipeError, StepError, stepErrorJson } from "./errors";
import { type Json, encodeFailure, encodeValue } from "./json";
import { runOperation } from "./ops";
import { type Recipe, parseRecipe } from "./recipe";
import type { Failure, Value } from "./value";

export type RunOutcome =
  | { kind: "done"; value: Value; failures: { step: number; failure: Failure }[] }
  | { kind: "stepFailed"; step: number; error: StepError }
  | { kind: "recipeFailed"; error: RecipeError };

/** The run output JSON (see conformance/README.md). */
export function runOutputJson(outcome: RunOutcome): Json {
  switch (outcome.kind) {
    case "done":
      return {
        ...encodeValue(outcome.value),
        failures: outcome.failures.map(({ step, failure }) => encodeFailure(failure, step)),
      };
    case "stepFailed":
      return { error: { ...stepErrorJson(outcome.error, outcome.step) } };
    case "recipeFailed":
      return { error: { code: outcome.error.code, message: outcome.error.message } };
  }
}

/** Runs the steps of a recipe on the input bytes. Step numbers count from 1, disabled steps included. */
export function runSteps(recipe: Recipe, input: Uint8Array): RunOutcome {
  let value: Value = { kind: "bytes", bytes: input };
  const failures: { step: number; failure: Failure }[] = [];
  for (const [index, step] of recipe.steps.entries()) {
    const number = index + 1;
    if (step.disabled) continue;
    try {
      const output = runOperation(step.op, step.args, value);
      value = output.value;
      failures.push(...output.failures.map((failure) => ({ step: number, failure })));
    } catch (error) {
      if (error instanceof StepError) return { kind: "stepFailed", step: number, error };
      throw error;
    }
  }
  return { kind: "done", value, failures };
}

/** Reads a recipe file and runs it on the input bytes. */
export function runRecipe(recipeText: string, input: Uint8Array): RunOutcome & { toJson(): Json } {
  let outcome: RunOutcome;
  try {
    outcome = runSteps(parseRecipe(recipeText), input);
  } catch (error) {
    if (!(error instanceof RecipeError)) throw error;
    outcome = { kind: "recipeFailed", error };
  }
  return { ...outcome, toJson: () => runOutputJson(outcome) };
}
