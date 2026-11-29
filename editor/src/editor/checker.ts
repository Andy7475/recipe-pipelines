// The recipe checker: runs a recipe step by step and works out what the editor shows next to each step.
//
// Each step is checked without the data where possible (operation, argument schema, field names and
// types), then run on the data. A step whose input fields are known is still checked when an earlier
// step failed on the data.

import { type Operation, operation } from "../runtime/catalogue";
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

/** A cell that a conversion failure set to null. */
export interface FailedCell {
  /** Row number, counted from 1. */
  row: number;
  /** Position of the field. No prototype operation moves fields, so it stays the same in later steps. */
  index: number;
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
  /** Cells that a conversion failure set to null, in this step or an earlier one. */
  failedCells: FailedCell[];
  /** True when the step could not run because an earlier step has no output. */
  notRun: boolean;
}

/** What is known about the value that passes from one step to the next. */
interface ValueBetweenSteps {
  /** null when unknown. */
  kind: Value["kind"] | null;
  fields: Field[] | null;
  /** null when there is no data (an earlier step failed). */
  value: Value | null;
  failedCells: FailedCell[];
  /** The last enabled step before this point, or 0 for the input. */
  lastEnabledStep: number;
}

export function checkRecipe(recipe: Recipe, input: Uint8Array): StepView[] {
  let current: ValueBetweenSteps = {
    kind: "bytes",
    fields: null,
    value: { kind: "bytes", bytes: input },
    failedCells: [],
    lastEnabledStep: 0,
  };
  return recipe.steps.map((step, index) => {
    const number = index + 1;
    const view: StepView = {
      step: number,
      disabled: step.disabled,
      inputFields: current.fields,
      outputFields: current.fields,
      pickerFields: pickerFields(step.op, current.fields),
      changes: [],
      error: null,
      value: current.value,
      failures: [],
      failedCells: current.failedCells,
      notRun: current.value === null,
    };
    if (step.disabled) return view;

    const next: ValueBetweenSteps = {
      kind: null,
      fields: null,
      value: null,
      failedCells: current.failedCells,
      lastEnabledStep: number,
    };
    try {
      if (current.kind === null) {
        view.notRun = true;
      } else {
        checkStep(step.op, current.kind, step.args);
        next.kind = operation(step.op)!.output;
        next.fields = current.fields ? outputSchema(step.op, current.fields, step.args) : null;
        if (current.value !== null) {
          const output = runOperation(step.op, step.args, current.value);
          next.value = output.value;
          if (output.value.kind === "table") next.fields = output.value.table.fields;
          view.failures = output.failures;
          next.failedCells = [...current.failedCells, ...failedCellsOf(output.failures, next.fields ?? [])];
        }
      }
    } catch (error) {
      if (!(error instanceof StepError)) throw error;
      view.error = errorWithStepContext(error, number, current.lastEnabledStep);
      next.value = null;
    }

    view.outputFields = next.fields;
    view.value = next.value;
    view.failedCells = next.failedCells;
    view.changes = changes(view.inputFields, next.fields);
    current = next;
    return view;
  });
}

/** The fields a field argument's picker offers: the given fields, limited to the types the argument accepts. */
export function offeredFields(op: Operation, argument: string, fields: Field[]): Field[] {
  const types = op.arguments.properties[argument]?.["x-ui"]?.fieldTypes;
  return types ? fields.filter((f) => types.includes(f.type)) : fields;
}

function pickerFields(reference: string, fields: Field[] | null): Record<string, Field[]> {
  const out: Record<string, Field[]> = {};
  const op = operation(reference);
  if (!op) return out;
  for (const [name, property] of Object.entries(op.arguments.properties)) {
    if (property["x-ui"]?.widget === "field") out[name] = offeredFields(op, name, fields ?? []);
  }
  return out;
}

/** The error as the editor shows it. A missing field names the step after which it no longer exists. */
function errorWithStepContext(error: StepError, step: number, lastEnabledStep: number): ErrorJson {
  const json = stepErrorJson(error, step);
  if (error.code === "fieldNotFound" && error.field !== undefined) {
    json.message =
      lastEnabledStep === 0
        ? `field ${error.field} does not exist in the input`
        : `field ${error.field} does not exist after step ${lastEnabledStep}`;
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

function failedCellsOf(failures: Failure[], fields: Field[]): FailedCell[] {
  return failures.map((f) => ({ row: f.row, index: fields.findIndex((field) => field.name === f.field) }));
}
