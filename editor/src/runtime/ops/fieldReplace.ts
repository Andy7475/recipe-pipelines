// field.replace@1: replaces a whole value, or every occurrence of a text in a value, in a string field.

import type { Field, Value } from "../value";
import { findStringField } from "./fields";
import { type OperationOutput, tableInput } from "./index";

interface Args {
  field: string;
  find: string;
  replaceWith: string;
  match: "whole" | "part";
}

export function fieldReplaceSchema(fields: Field[], args: Args): Field[] {
  findStringField(fields, args.field, "field.replace@1");
  return fields;
}

function replace(text: string, args: Args): string {
  if (args.match === "whole") return text === args.find ? args.replaceWith : text;
  // split and join treat both texts as plain text. (String.replaceAll would read $& in replaceWith.)
  return text.split(args.find).join(args.replaceWith);
}

export function fieldReplace(args: Args, input: Value): OperationOutput {
  const table = tableInput(input);
  const index = findStringField(table.fields, args.field, "field.replace@1");
  const rows = table.rows.map((row) => {
    const text = row[index];
    if (typeof text !== "string") return row;
    const out = row.slice();
    out[index] = replace(text, args);
    return out;
  });
  return { value: { kind: "table", table: { fields: table.fields, rows } }, failures: [] };
}
