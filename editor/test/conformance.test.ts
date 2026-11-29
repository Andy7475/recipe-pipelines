// Runs every case in conformance/ against the TypeScript runtime.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { decodeInput, encodeOperationResult } from "../src/runtime/json";
import { runOperation } from "../src/runtime/ops";
import { runRecipe } from "../src/runtime/run";
import { StepError } from "../src/runtime/errors";

const conformance = join(__dirname, "../../conformance");

function directories(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .filter((name) => statSync(join(dir, name)).isDirectory());
}

/** `message` is for people to read and is never compared. */
function withoutMessage(value: any): any {
  if (value?.error) {
    const { message: _message, ...error } = value.error;
    return { ...value, error };
  }
  return value;
}

const operationCases = directories(conformance)
  .filter((name) => name !== "recipes")
  .flatMap((dir) =>
    readdirSync(join(conformance, dir))
      .filter((file) => file.endsWith(".yaml"))
      .sort()
      .map((file) => `${dir}/${file}`),
  );

describe("operation cases", () => {
  it.each(operationCases)("%s", (path) => {
    const testCase = parse(readFileSync(join(conformance, path), "utf8"));
    const input = decodeInput(testCase.input);
    let result;
    try {
      result = runOperation(testCase.op, testCase.args, input);
    } catch (error) {
      if (!(error instanceof StepError)) throw error;
      result = error;
    }
    expect(withoutMessage(encodeOperationResult(result))).toEqual(testCase.expect);
  });
});

describe("recipe cases", () => {
  it.each(directories(join(conformance, "recipes")))("%s", (name) => {
    const dir = join(conformance, "recipes", name);
    const recipe = readFileSync(join(dir, "recipe.yaml"), "utf8");
    const input = new Uint8Array(readFileSync(join(dir, "input.csv")));
    const expected = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8"));
    expect(withoutMessage(runRecipe(recipe, input).toJson())).toEqual(expected);
  });
});
