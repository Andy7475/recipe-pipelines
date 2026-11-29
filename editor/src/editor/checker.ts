// The recipe checker: runs a recipe step by step and works out what the editor shows next to each step.
//
// Each step is checked without the data where possible (operation, argument schema, field names and
// types), then run on the data. A step whose input fields are known is still checked when an earlier
// step failed on the data.

import { operation } from "../runtime/catalogue";
import { type ErrorJson, StepError, stepErrorJson } from "../runtime/errors";
import { checkStep, outputSchema, runOperation } from "../runtime/ops";
import type { Recipe } from "../runtime/recipe";
import type { Failure, Field, Value } from "../runtime/value";

export interface FieldChange {
  /** Position of the field in the step's output. */
  index: number;
  kind: "renamed" | "typeChanged";
  /** The field's name before the step. */
  from: string;
}

export interface StepView {
  /** Step number, counted from 1. */
  step: number;
  disabled: boolean;
  /** The fields before the step, or null when the input is bytes or unknown. */
  inputFields: Field[] | null;
  /** The fields after the step, or null when they are unknown. */
  outputFields: Field[] | null;
  /** For each field argument, the fields its picker offers. */
  pickerFields: Record<string, Field[]>;
  changes: FieldChange[];
  error: ErrorJson | null;
  /** The value after the step, or null when the step did not run. */
  value: Value | null;
  /** This step's conversion failures. */
  failures: Failure[];
  /** Cells that a conversion failure set to null, in this step or an earlier one: [row from 1, field index]. */
  failedCells: [number, number][];
  /** True when the step could not run because an earlier step has no output. */
  notRun: boolean;
}

/** What is known about the value between two steps. */
interface Between {
  /** null when unknown. */
  kind: Value["kind"] | null;
  fields: Field[] | null;
  /** null when there is no data (an earlier step failed). */
  value: Value | null;
  failedCells: [number, number][];
  /** The last enabled step before this point, or 0 for the input. */
  lastStep: number;
}

export function checkRecipe(recipe: Recipe, input: Uint8Array): StepView[] {
  let at: Between = {
    kind: "bytes",
    fields: null,
    value: { kind: "bytes", bytes: input },
    failedCells: [],
    lastStep: 0,
  };
  return recipe.steps.map((step, index) => {
    const number = index + 1;
    const view: StepView = {
      step: number,
      disabled: step.disabled,
      inputFields: at.fields,
      outputFields: at.fields,
      pickerFields: pickerFields(step.op, at.fields),
      changes: [],
      error: null,
      value: at.value,
      failures: [],
      failedCells: at.failedCells,
      notRun: at.value === null,
    };
    if (step.disabled) return view;

    const next: Between = { kind: null, fields: null, value: null, failedCells: at.failedCells, lastStep: number };
    try {
      if (at.kind === null) {
        view.notRun = true;
      } else {
        checkStep(step.op, at.kind, step.args);
        next.kind = operation(step.op)!.output;
        next.fields = at.fields ? outputSchema(step.op, at.fields, step.args) : null;
        if (at.value !== null) {
          const output = runOperation(step.op, step.args, at.value);
          next.value = output.value;
          if (output.value.kind === "table") next.fields = output.value.table.fields;
          view.failures = output.failures;
          next.failedCells = [...at.failedCells, ...cellsOf(output.failures, next.fields ?? [])];
        }
      }
    } catch (error) {
      if (!(error instanceof StepError)) throw error;
      view.error = describe(error, number, at.lastStep);
      next.value = null;
    }

    view.outputFields = next.fields;
    view.value = next.value;
    view.failedCells = next.failedCells;
    view.changes = changes(view.inputFields, next.fields);
    at = next;
    return view;
  });
}

function pickerFields(reference: string, fields: Field[] | null): Record<string, Field[]> {
  const out: Record<string, Field[]> = {};
  const op = operation(reference);
  if (!op) return out;
  for (const [name, property] of Object.entries(op.arguments.properties)) {
    const ui = property["x-ui"];
    if (ui?.widget !== "field") continue;
    out[name] = (fields ?? []).filter((f) => !ui.fieldTypes || ui.fieldTypes.includes(f.type));
  }
  return out;
}

function describe(error: StepError, step: number, lastStep: number): ErrorJson {
  const json = stepErrorJson(error, step);
  if (error.code === "fieldNotFound" && error.field !== undefined) {
    json.message =
      lastStep === 0
        ? `field ${error.field} does not exist in the input`
        : `field ${error.field} does not exist after step ${lastStep}`;
  }
  return json;
}

/** Compares fields position by position. All prototype operations keep fields in place. */
function changes(before: Field[] | null, after: Field[] | null): FieldChange[] {
  if (!before || !after || before.length !== after.length) return [];
  const out: FieldChange[] = [];
  after.forEach((field, index) => {
    const old = before[index];
    if (old.name !== field.name) out.push({ index, kind: "renamed", from: old.name });
    else if (old.type !== field.type || old.scale !== field.scale) out.push({ index, kind: "typeChanged", from: old.name });
  });
  return out;
}

function cellsOf(failures: Failure[], fields: Field[]): [number, number][] {
  return failures.map((f) => [f.row, fields.findIndex((field) => field.name === f.field)]);
}
