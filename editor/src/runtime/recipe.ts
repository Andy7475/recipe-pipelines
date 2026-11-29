// Reading recipe files.


import { recipeProblem, supportsCatalogue } from "./catalogue";
import { RecipeError } from "./errors";
import { readYaml } from "./yaml";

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

/** Reads a recipe file. JSON is also YAML, so a JSON recipe file reads the same way. Throws RecipeError. */
export function parseRecipe(text: string): Recipe {
  let json: any;
  try {
    json = readYaml(text);
  } catch (error) {
    throw RecipeError.invalid((error as Error).message);
  }
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    throw RecipeError.invalid("the recipe file must be a mapping");
  }
  if (Number.isInteger(json.recipe) && json.recipe !== FORMAT_VERSION) {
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
