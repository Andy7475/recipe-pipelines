// Operations, and running one operation on one value.

import { argumentProblem, operation } from "../catalogue";
import { StepError } from "../errors";
import type { Failure, Value } from "../value";
import { csvRead } from "./csvRead";

/** What one operation produces: a value, and the conversion failures that became null. */
export interface OperationOutput {
  value: Value;
  failures: Failure[];
}

type Implementation = (args: any, input: Value) => OperationOutput;

const implementations: Record<string, Implementation> = {
  "csv.read@1": csvRead,
};

/** Runs one operation, named by reference (`csv.read@1`), on one input value. Throws StepError. */
export function runOperation(reference: string, args: unknown, input: Value): OperationOutput {
  const op = operation(reference);
  if (!op) throw new StepError("operationUnknown", `operation ${reference} is not in the catalogue`);
  if (input.kind !== op.input) {
    throw new StepError("valueTypeMismatch", `${reference} needs ${op.input} input, but the input is ${input.kind}`);
  }
  const problem = argumentProblem(reference, args);
  if (problem !== null) throw StepError.argumentInvalid(problem);
  const implementation = implementations[reference];
  if (!implementation) throw new Error(`${reference} is in the catalogue but has no implementation`);
  return implementation(args, input);
}
