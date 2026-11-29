// Recipe files as the editor reads and writes them.
//
// The editor always writes one fixed form: fixed key order (arguments in the order of the operation's
// argument schema), every string in double quotes with JSON escapes, lists on one line. Loading a file
// the editor wrote and saving it again gives the same bytes. A file written by hand gives the same
// recipe, but its comments and formatting are lost.

import { operation } from "../runtime/catalogue";
import { FORMAT_VERSION, type Recipe, parseRecipe } from "../runtime/recipe";

/** Reads a recipe file. Throws RecipeError. */
export function loadRecipeFile(text: string): Recipe {
  return parseRecipe(text);
}

export function writeRecipeFile(recipe: Recipe): string {
  const lines = [`recipe: ${FORMAT_VERSION}`, `name: ${quote(recipe.name)}`, `catalogue: ${quote(recipe.catalogue)}`];
  if (recipe.steps.length === 0) {
    lines.push("steps: []");
  } else {
    lines.push("steps:");
    for (const step of recipe.steps) {
      lines.push(`  - op: ${quote(step.op)}`);
      const keys = argumentOrder(step.op, step.args);
      if (keys.length === 0) {
        lines.push("    args: {}");
      } else {
        lines.push("    args:");
        for (const key of keys) lines.push(`      ${key}: ${scalar(step.args[key])}`);
      }
      lines.push(`    disabled: ${step.disabled}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** Argument names in the order of the operation's argument schema, then any others in their own order. */
function argumentOrder(reference: string, args: Record<string, unknown>): string[] {
  const schemaOrder = Object.keys(operation(reference)?.arguments.properties ?? {});
  const known = schemaOrder.filter((key) => key in args);
  const others = Object.keys(args).filter((key) => !schemaOrder.includes(key));
  return [...known, ...others];
}

/**
 * A JSON string is a valid YAML double-quoted string. JSON.stringify escapes the C0 control characters;
 * YAML also does not allow DEL, the C1 control characters (U+0085 is escaped too, because YAML 1.1
 * reads it as a line break) or U+FFFE and U+FFFF in a file, so those are escaped as \uXXXX as well.
 */
function quote(text: string): string {
  return JSON.stringify(text).replace(
    /[\u007f-\u009f\ufffe\uffff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

function scalar(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(scalar).join(", ")}]`;
  if (typeof value === "string") return quote(value);
  // Numbers, booleans, null, and (for recipes edited by hand) objects: JSON is valid YAML flow style.
  return JSON.stringify(value);
}
