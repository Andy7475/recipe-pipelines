// The editor's recipe file reader and writer.

import { describe, expect, it } from "vitest";

import { writeRecipeFile } from "../src/editor/recipeFile";
import { parseRecipe } from "../src/runtime/recipe";
import type { Recipe } from "../src/runtime/recipe";

const example: Recipe = {
  name: "clean-people",
  catalogue: "core@0.1",
  steps: [
    { op: "csv.read@1", args: { headerRow: true, delimiter: "," }, disabled: false },
    { op: "field.rename@1", args: { newName: "name", field: "full_name" }, disabled: false },
    {
      op: "field.convert@1",
      args: {
        field: "is_member",
        to: "boolean",
        trueValues: ["1"],
        falseValues: ["0"],
        onFailure: "setNull",
        onEmptyString: "setNull",
      },
      disabled: true,
    },
    { op: "field.convert@1", args: { field: "price", to: "decimal", scale: 2, onFailure: "stop", onEmptyString: "fail" }, disabled: false },
  ],
};

// Written by hand from the spec: fixed key order, every string in double quotes, lists on one line.
const exampleFile = `recipe: 1
name: "clean-people"
catalogue: "core@0.1"
steps:
  - op: "csv.read@1"
    args:
      delimiter: ","
      headerRow: true
    disabled: false
  - op: "field.rename@1"
    args:
      field: "full_name"
      newName: "name"
    disabled: false
  - op: "field.convert@1"
    args:
      field: "is_member"
      to: "boolean"
      trueValues: ["1"]
      falseValues: ["0"]
      onFailure: "setNull"
      onEmptyString: "setNull"
    disabled: true
  - op: "field.convert@1"
    args:
      field: "price"
      to: "decimal"
      scale: 2
      onFailure: "stop"
      onEmptyString: "fail"
    disabled: false
`;

describe("writeRecipeFile", () => {
  it("writes the fixed form, with arguments in the order of the argument schema", () => {
    expect(writeRecipeFile(example)).toBe(exampleFile);
  });

  it("writes a recipe with no steps", () => {
    expect(writeRecipeFile({ name: "empty", catalogue: "core@0.1", steps: [] })).toBe(
      'recipe: 1\nname: "empty"\ncatalogue: "core@0.1"\nsteps: []\n',
    );
  });

  it("escapes strings so that they read back the same", () => {
    const tricky: Recipe = {
      name: 'say "hi"',
      catalogue: "core@0.1",
      steps: [
        { op: "csv.read@1", args: { delimiter: "\t", headerRow: false }, disabled: false },
        {
          op: "field.replace@1",
          args: { field: "a: b # c", find: "\\", replaceWith: "é\n", match: "part" },
          disabled: false,
        },
      ],
    };
    const text = writeRecipeFile(tricky);
    expect(text).toContain('delimiter: "\\t"');
    expect(parseRecipe(text)).toEqual(tricky);
  });

  it("escapes characters that YAML does not allow in a file, so every runtime can read the file", () => {
    const controls: Recipe = {
      name: "controls",
      catalogue: "core@0.1",
      steps: [
        {
          op: "field.replace@1",
          args: { field: "a", find: "x\u007fy", replaceWith: "\u0085\u0080\u009f\ufffe", match: "part" },
          disabled: false,
        },
      ],
    };
    const text = writeRecipeFile(controls);
    expect(text).toContain(String.raw`find: "x\u007fy"`);
    expect(text).toContain(String.raw`replaceWith: "\u0085\u0080\u009f\ufffe"`);
    expect(text).not.toMatch(/[\u007f-\u009f\ufffe]/);
    expect(parseRecipe(text)).toEqual(controls);
  });
});

describe("parseRecipe on recipe files", () => {
  it("gives back the same bytes when a file the editor wrote is loaded and saved", () => {
    expect(writeRecipeFile(parseRecipe(exampleFile))).toBe(exampleFile);
  });

  it("reads a file written by hand and saves it in the fixed form, losing comments", () => {
    const byHand = `# Clean the people file.
name: clean-people
recipe: 1
catalogue: core@0.1
steps:
  - { op: csv.read@1, disabled: false, args: { delimiter: ",", headerRow: true } }
`;
    const recipe = parseRecipe(byHand);
    expect(recipe.steps).toEqual([example.steps[0]]);
    expect(writeRecipeFile(recipe)).toBe(exampleFile.split("  - op: \"field.rename@1\"")[0]);
  });

  it("throws a recipe error for a file that is not a recipe", () => {
    expect(() => parseRecipe("recipe: 2\nname: x\ncatalogue: core@0.1\nsteps: []\n")).toThrow(
      expect.objectContaining({ code: "recipeVersionUnsupported" }),
    );
  });
});

describe("the whitepaper example recipe", () => {
  it("is in the fixed form, so loading and saving it gives the same bytes", async () => {
    const { readFileSync } = await import("node:fs");
    const path = new URL("../../conformance/recipes/whitepaper-example/recipe.yaml", import.meta.url);
    const text = readFileSync(path, "utf8");
    expect(writeRecipeFile(parseRecipe(text))).toBe(text);
  });
});
