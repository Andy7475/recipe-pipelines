// The catalogue, bundled into each build from ../catalogue.

import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";

import catalogueJson from "../../../catalogue/catalogue.json";
import recipeSchema from "../../../catalogue/recipe.schema.json";

const schemaFiles = import.meta.glob("../../../catalogue/operations/*.schema.json", {
  eager: true,
  import: "default",
}) as Record<string, ArgumentSchema>;

/** The parts of an argument schema the editor reads. Runtimes only validate against it. */
export interface ArgumentSchema {
  properties: Record<string, PropertySchema>;
  required: string[];
  allOf?: unknown[];
}

export interface PropertySchema {
  type?: string;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  items?: { type?: string };
  "x-ui"?: PropertyUi;
}

/** UI hints for one argument. Runtimes ignore them. */
export interface PropertyUi {
  label?: string;
  /** "field" shows a drop-down of the fields that exist before the step. */
  widget?: "field" | "lines";
  /** Field types the field picker offers. Leave out for every field type. */
  fieldTypes?: string[];
  optionLabels?: Record<string, string>;
  /** Show the argument only when another argument has one of these values. */
  showWhen?: Record<string, unknown[]>;
}

export interface Operation {
  reference: string;
  id: string;
  version: number;
  title: string;
  description: string;
  input: "bytes" | "table";
  output: "bytes" | "table";
  arguments: ArgumentSchema;
}

// strictRequired is off: `then: { required: [...] }` names properties defined at the top level, which is valid.
const ajv = new Ajv2020({ strict: true, strictRequired: false, allErrors: false });
ajv.addKeyword({ keyword: "x-ui" });

const validators = new Map<string, ValidateFunction>();

export const catalogueName: string = catalogueJson.name;
export const catalogueVersion: string = catalogueJson.version;
export const catalogueReference = `${catalogueName}@${catalogueVersion}`;

export const operations: Operation[] = catalogueJson.operations.map((entry) => {
  const reference = `${entry.id}@${entry.version}`;
  const schema = schemaFiles[`../../../catalogue/${entry.arguments}`];
  if (!schema) throw new Error(`no argument schema bundled for ${reference}`);
  validators.set(reference, ajv.compile(schema));
  return {
    reference,
    id: entry.id,
    version: entry.version,
    title: entry.title,
    description: entry.description,
    input: entry.input as Operation["input"],
    output: entry.output as Operation["output"],
    arguments: schema,
  };
});

const recipeValidator = ajv.compile(recipeSchema);

export function operation(reference: string): Operation | undefined {
  return operations.find((op) => op.reference === reference);
}

function describeProblem(validate: ValidateFunction): string | null {
  const error = validate.errors?.[0];
  if (!error) return null;
  return `${error.message ?? "invalid"} (at ${error.instancePath || "/"})`;
}

/** Checks arguments against the operation's argument schema. Returns null when they are valid. */
export function argumentProblem(reference: string, args: unknown): string | null {
  const validate = validators.get(reference)!;
  return validate(args) ? null : describeProblem(validate);
}

/** Checks a recipe file's structure against recipe.schema.json. */
export function recipeProblem(recipe: unknown): string | null {
  return recipeValidator(recipe) ? null : describeProblem(recipeValidator);
}

function parseVersion(text: string): [number, number] | null {
  const match = /^([0-9]+)\.([0-9]+)$/.exec(text);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** Whether this runtime can run recipes written for catalogue `name@major.minor`. */
export function supportsCatalogue(reference: string): boolean {
  const at = reference.indexOf("@");
  if (at < 0) return false;
  const wanted = parseVersion(reference.slice(at + 1));
  const own = parseVersion(catalogueVersion)!;
  return (
    wanted !== null && reference.slice(0, at) === catalogueName && wanted[0] === own[0] && wanted[1] <= own[1]
  );
}
