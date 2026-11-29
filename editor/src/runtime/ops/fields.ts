// Finding the field a step names, with the step errors every operation gives for a missing or wrong field.

import { StepError } from "../errors";
import type { Field } from "../value";

/** The position of a field, or a fieldNotFound step error. */
export function findField(fields: Field[], name: string): number {
  const index = fields.findIndex((f) => f.name === name);
  if (index < 0) throw StepError.fieldNotFound(name);
  return index;
}

/** The position of a string field, or a fieldNotFound or fieldTypeMismatch step error. */
export function findStringField(fields: Field[], name: string, reference: string): number {
  const index = findField(fields, name);
  if (fields[index].type !== "string") {
    throw new StepError(
      "fieldTypeMismatch",
      `field ${name} is not a string field; ${reference} works only on string fields`,
      undefined,
      name,
    );
  }
  return index;
}
