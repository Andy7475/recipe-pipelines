// field.convert@1: converts a string field to an integer, decimal, boolean or date field.

import { StepError } from "../errors";
import { DatePattern } from "./datePattern";
import type { Cell, Failure, Field, Value } from "../value";
import { type OperationOutput, tableInput } from "./index";

interface Args {
  field: string;
  to: "integer" | "decimal" | "boolean" | "date";
  scale?: number;
  dateFormat?: string;
  trueValues?: string[];
  falseValues?: string[];
  onFailure: "stop" | "setNull";
  onEmptyString: "setNull" | "fail";
}

/** What a string is converted to: the new field and a function for one non-empty string (undefined = failure). */
interface Target {
  field(name: string): Field;
  convert(text: string): Cell | undefined;
}

function target(args: Args): Target {
  switch (args.to) {
    case "integer":
      return { field: (name) => ({ name, type: "integer" }), convert: parseInteger };
    case "decimal": {
      const scale = args.scale!;
      return { field: (name) => ({ name, type: "decimal", scale }), convert: (text) => parseDecimal(text, scale) };
    }
    case "boolean": {
      const trues = args.trueValues!;
      const falses = args.falseValues!;
      const both = trues.find((v) => falses.includes(v));
      if (both !== undefined) {
        throw StepError.argumentInvalid(`${JSON.stringify(both)} is in both trueValues and falseValues`);
      }
      return {
        field: (name) => ({ name, type: "boolean" }),
        convert: (text) => (trues.includes(text) ? true : falses.includes(text) ? false : undefined),
      };
    }
    case "date": {
      let pattern: DatePattern;
      try {
        pattern = DatePattern.parse(args.dateFormat!);
      } catch (error) {
        throw StepError.argumentInvalid((error as Error).message);
      }
      return { field: (name) => ({ name, type: "date" }), convert: (text) => pattern.parseDate(text) ?? undefined };
    }
  }
}

function fieldIndex(fields: Field[], args: Args): number {
  const index = fields.findIndex((f) => f.name === args.field);
  if (index < 0) throw StepError.fieldNotFound(args.field);
  if (fields[index].type !== "string") {
    throw new StepError(
      "fieldTypeMismatch",
      `field ${args.field} is not a string field; field.convert@1 converts only string fields`,
      undefined,
      args.field,
    );
  }
  return index;
}

export function fieldConvertSchema(fields: Field[], args: Args): Field[] {
  const index = fieldIndex(fields, args);
  const to = target(args);
  return fields.map((f, i) => (i === index ? to.field(f.name) : f));
}

export function fieldConvert(args: Args, input: Value): OperationOutput {
  const table = tableInput(input);
  const index = fieldIndex(table.fields, args);
  const to = target(args);
  const failures: Failure[] = [];
  const rows = table.rows.map((row, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const text = row[index];
    if (text === null) return row;
    if (typeof text !== "string") throw new Error("a string field holds only strings and null");
    let converted: Cell | undefined;
    if (text === "") converted = args.onEmptyString === "fail" ? undefined : null;
    else converted = to.convert(text);
    if (converted === undefined) {
      if (args.onFailure === "stop") {
        throw new StepError(
          "conversionFailure",
          `row ${rowNumber}: ${JSON.stringify(text)} in field ${args.field} cannot be converted`,
          rowNumber,
          args.field,
        );
      }
      failures.push({ row: rowNumber, field: args.field, value: text });
      converted = null;
    }
    const out = row.slice();
    out[index] = converted;
    return out;
  });
  const fields = table.fields.map((f, i) => (i === index ? to.field(f.name) : f));
  return { value: { kind: "table", table: { fields, rows } }, failures };
}

const INTEGER_MIN = -(2n ** 63n);
const INTEGER_MAX = 2n ** 63n - 1n;

/** -?[0-9]+, in the 64-bit signed range. */
function parseInteger(text: string): bigint | undefined {
  if (!/^-?[0-9]+$/.test(text)) return undefined;
  const value = BigInt(text);
  return value < INTEGER_MIN || value > INTEGER_MAX ? undefined : value;
}

/** -?[0-9]+(\.[0-9]+)? with at most `scale` digits after the point, in canonical form. */
function parseDecimal(text: string, scale: number): string | undefined {
  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(text);
  if (!match) return undefined;
  const [, minus, digits, given = ""] = match;
  if (given.length > scale) return undefined;
  const whole = digits.replace(/^0+/, "") || "0";
  const fraction = given.padEnd(scale, "0");
  const zero = whole === "0" && /^0*$/.test(fraction);
  const sign = minus && !zero ? "-" : "";
  return scale === 0 ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}
