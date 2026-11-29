// field.rename@1: gives a field a new name. The field keeps its position, type and values.

import { StepError } from "../errors";
import type { Field, Value } from "../value";
import { type OperationOutput, tableInput } from "./index";

interface Args {
  field: string;
  newName: string;
}

export function fieldRenameSchema(fields: Field[], args: Args): Field[] {
  const index = fields.findIndex((f) => f.name === args.field);
  if (index < 0) throw StepError.fieldNotFound(args.field);
  if (args.newName !== args.field && fields.some((f) => f.name === args.newName)) {
    throw new StepError("fieldExists", `a field named ${args.newName} already exists`, undefined, args.newName);
  }
  return fields.map((f, i) => (i === index ? { ...f, name: args.newName } : f));
}

export function fieldRename(args: Args, input: Value): OperationOutput {
  const table = tableInput(input);
  const fields = fieldRenameSchema(table.fields, args);
  return { value: { kind: "table", table: { fields, rows: table.rows } }, failures: [] };
}
