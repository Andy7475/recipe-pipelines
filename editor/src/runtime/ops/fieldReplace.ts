// field.replace@1: replaces a whole value, or every occurrence of a text in a value, in a string field.

import { StepError } from "../errors";
import type { Field, Value } from "../value";
import { type OperationOutput, tableInput } from "./index";

interface Args {
  field: string;
  find: string;
  replaceWith: string;
  match: "whole" | "part";
}

function fieldIndex(fields: Field[], args: Args): number {
  const index = fields.findIndex((f) => f.name === args.field);
  if (index < 0) throw StepError.fieldNotFound(args.field);
  if (fields[index].type !== "string") {
    throw new StepError(
      "fieldTypeMismatch",
      `field ${args.field} is not a string field; field.replace@1 works only on string fields`,
      undefined,
      args.field,
    );
  }
  return index;
}

export function fieldReplaceSchema(fields: Field[], args: Args): Field[] {
  fieldIndex(fields, args);
  return fields;
}

export function fieldReplace(args: Args, input: Value): OperationOutput {
  const table = tableInput(input);
  const index = fieldIndex(table.fields, args);
  const rows = table.rows.map((row) => {
    const text = row[index];
    if (typeof text !== "string") return row;
    // split and join treat both texts as plain text. (String.replaceAll would read $& in replaceWith.)
    const replaced =
      args.match === "whole"
        ? text === args.find
          ? args.replaceWith
          : text
        : text.split(args.find).join(args.replaceWith);
    const out = row.slice();
    out[index] = replaced;
    return out;
  });
  return { value: { kind: "table", table: { fields: table.fields, rows } }, failures: [] };
}
