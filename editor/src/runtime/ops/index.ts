// Operations, and running one operation on one value.

import { argumentProblem, operation } from "../catalogue";
import { StepError } from "../errors";
import type { Failure, Field, Table, Value } from "../value";
import { csvRead } from "./csvRead";
import { fieldConvert, fieldConvertSchema } from "./fieldConvert";
import { fieldRename, fieldRenameSchema } from "./fieldRename";
import { fieldReplace, fieldReplaceSchema } from "./fieldReplace";

/** What one operation produces: a value, and the conversion failures that became null. */
export interface OperationOutput {
  value: Value;
  failures: Failure[];
}

interface Implementation {
  run(args: any, input: Value): OperationOutput;
  /**
   * For table → table operations: the fields after the step, worked out without the data.
   * Throws the same StepError that run would throw for a problem with the fields or arguments.
   */
  outputSchema?(fields: Field[], args: any): Field[];
}

const implementations: Record<string, Implementation> = {
  "csv.read@1": { run: csvRead },
  "field.rename@1": { run: fieldRename, outputSchema: fieldRenameSchema },
  "field.convert@1": { run: fieldConvert, outputSchema: fieldConvertSchema },
  "field.replace@1": { run: fieldReplace, outputSchema: fieldReplaceSchema },
};

/** The table inside a value whose type the dispatch has already checked. */
export function tableInput(input: Value): Table {
  if (input.kind !== "table") throw new Error("input type is checked before run");
  return input.table;
}

function implementation(reference: string): Implementation {
  const found = implementations[reference];
  if (!found) throw new Error(`${reference} is in the catalogue but has no implementation`);
  return found;
}

/** Checks that an operation exists, takes this kind of input, and has valid arguments. Throws StepError. */
export function checkStep(reference: string, inputKind: Value["kind"], args: unknown): void {
  const op = operation(reference);
  if (!op) throw new StepError("operationUnknown", `operation ${reference} is not in the catalogue`);
  if (inputKind !== op.input) {
    throw new StepError("valueTypeMismatch", `${reference} needs ${op.input} input, but the input is ${inputKind}`);
  }
  const problem = argumentProblem(reference, args);
  if (problem !== null) throw StepError.argumentInvalid(problem);
}

/**
 * The fields after a table → table step, worked out without the data. Returns null for operations whose
 * output fields depend on the data (csv.read). Throws StepError.
 */
export function outputSchema(reference: string, fields: Field[], args: unknown): Field[] | null {
  checkStep(reference, "table", args);
  return implementation(reference).outputSchema?.(fields, args) ?? null;
}

/** Runs one operation, named by reference (`csv.read@1`), on one input value. Throws StepError. */
export function runOperation(reference: string, args: unknown, input: Value): OperationOutput {
  checkStep(reference, input.kind, args);
  return implementation(reference).run(args, input);
}
