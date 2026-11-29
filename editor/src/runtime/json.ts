// The JSON form of values, run output and errors (see conformance/README.md and ADR 0002).

import { decodeBase64, encodeBase64 } from "./base64";
import { StepError, stepErrorJson } from "./errors";
import type { OperationOutput } from "./ops";
import { type Cell, type Failure, type Field, type Table, type Value, isoDate } from "./value";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type { Json };

// ---- Encoding ----

export function encodeField(field: Field): Json {
  return field.type === "decimal"
    ? { name: field.name, type: field.type, scale: field.scale ?? 0 }
    : { name: field.name, type: field.type };
}

export function encodeCell(cell: Cell): Json {
  return typeof cell === "bigint" ? cell.toString() : cell;
}

export function encodeValue(value: Value): { [key: string]: Json } {
  if (value.kind === "bytes") return { bytes: encodeBase64(value.bytes) };
  return {
    fields: value.table.fields.map(encodeField),
    rows: value.table.rows.map((row) => row.map(encodeCell)),
  };
}

export function encodeFailure(failure: Failure, step?: number): Json {
  const out: { [key: string]: Json } = {};
  if (step !== undefined) out.step = step;
  out.row = failure.row;
  out.field = failure.field;
  out.value = failure.value;
  return out;
}

/** The JSON form of one operation's result, as an operation case expects it. */
export function encodeOperationResult(result: OperationOutput | StepError): Json {
  if (result instanceof StepError) return { error: { ...stepErrorJson(result) } };
  return { ...encodeValue(result.value), failures: result.failures.map((f) => encodeFailure(f)) };
}

// ---- Decoding ----

/** Decodes the `input` of an operation case: `text`, `base64`, or a table. */
export function decodeInput(input: any): Value {
  if (typeof input?.text === "string") {
    return { kind: "bytes", bytes: new TextEncoder().encode(input.text) };
  }
  if (typeof input?.base64 === "string") {
    return { kind: "bytes", bytes: decodeBase64(input.base64) };
  }
  return { kind: "table", table: decodeTable(input) };
}

export function decodeTable(json: any): Table {
  if (!Array.isArray(json?.fields) || !Array.isArray(json?.rows)) {
    throw new Error("a table needs fields and rows arrays");
  }
  const fields: Field[] = json.fields.map(decodeField);
  const rows: Cell[][] = json.rows.map((row: unknown) => {
    if (!Array.isArray(row) || row.length !== fields.length) {
      throw new Error(`row ${JSON.stringify(row)} does not have ${fields.length} values`);
    }
    return row.map((cell, i) => decodeCell(fields[i], cell));
  });
  return { fields, rows };
}

function decodeField(json: any): Field {
  if (typeof json?.name !== "string") throw new Error("field name must be a string");
  switch (json.type) {
    case "string":
    case "integer":
    case "boolean":
    case "date":
      return { name: json.name, type: json.type };
    case "decimal":
      if (!Number.isInteger(json.scale) || json.scale < 0) throw new Error("decimal field needs a scale");
      return { name: json.name, type: "decimal", scale: json.scale };
    default:
      throw new Error(`unknown field type ${JSON.stringify(json.type)}`);
  }
}

function decodeCell(field: Field, json: unknown): Cell {
  if (json === null) return null;
  const invalid = () => new Error(`${JSON.stringify(json)} is not a valid ${field.type} value`);
  switch (field.type) {
    case "string":
      if (typeof json !== "string") throw invalid();
      return json;
    case "integer": {
      if (typeof json !== "string" || !/^-?(0|[1-9][0-9]*)$/.test(json) || json === "-0") throw invalid();
      return BigInt(json);
    }
    case "decimal": {
      if (typeof json !== "string") throw invalid();
      const fraction = json.split(".")[1] ?? "";
      if (fraction.length !== field.scale) throw invalid();
      return json;
    }
    case "boolean":
      if (typeof json !== "boolean") throw invalid();
      return json;
    case "date": {
      const match = typeof json === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(json) : null;
      if (!match || isoDate(+match[1], +match[2], +match[3]) === null) throw invalid();
      return json as string;
    }
  }
}
