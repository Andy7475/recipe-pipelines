// Reading recipe files.

import { parse } from "yaml";

import { recipeProblem, supportsCatalogue } from "./catalogue";
import { RecipeError } from "./errors";

/** The only recipe file format version this runtime reads. */
export const FORMAT_VERSION = 1;

export interface Step {
  op: string;
  args: Record<string, unknown>;
  disabled: boolean;
}

export interface Recipe {
  name: string;
  catalogue: string;
  steps: Step[];
}

/** Reads a recipe file (YAML or JSON). Throws RecipeError. */
export function parseRecipe(text: string): Recipe {
  let json: any;
  try {
    // uniqueKeys (the default) makes a duplicate key an error.
    json = parse(text, { uniqueKeys: true });
  } catch (error) {
    throw RecipeError.invalid(`the recipe file is not valid YAML: ${(error as Error).message}`);
  }
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    throw RecipeError.invalid("the recipe file must be a mapping");
  }
  if (Number.isInteger(json.recipe) && json.recipe >= 0 && json.recipe !== FORMAT_VERSION) {
    throw new RecipeError(
      "recipeVersionUnsupported",
      `recipe format version ${json.recipe} is not supported; this runtime reads version ${FORMAT_VERSION}`,
    );
  }
  const problem = recipeProblem(json);
  if (problem !== null) throw RecipeError.invalid(problem);
  if (!supportsCatalogue(json.catalogue)) {
    throw new RecipeError("catalogueUnsupported", `catalogue ${json.catalogue} is not supported by this runtime`);
  }
  return { name: json.name, catalogue: json.catalogue, steps: json.steps };
}
