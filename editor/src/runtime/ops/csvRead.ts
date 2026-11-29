// csv.read@1: reads CSV text into a table of string fields.
//
// RFC 4180 quoting, UTF-8 only, a leading byte order mark removed, rows ending in \n or \r\n.
// No types are inferred: every field is a string and an empty cell is the empty string.

import { StepError } from "../errors";
import type { Cell, Table, Value } from "../value";
import type { OperationOutput } from "./index";

interface Args {
  delimiter: string;
  headerRow: boolean;
}

const BYTE_ORDER_MARK = [0xef, 0xbb, 0xbf];

export function csvRead(args: Args, input: Value): OperationOutput {
  if (input.kind !== "bytes") throw new Error("input type is checked before run");
  let bytes = input.bytes;
  if (BYTE_ORDER_MARK.every((b, i) => bytes[i] === b)) bytes = bytes.subarray(3);

  let text: string;
  try {
    // ignoreBOM: true keeps any further byte order mark as text; only one is removed, above.
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new StepError("csvInvalidUtf8", "the input is not valid UTF-8");
  }

  // Row numbers count data rows from 1. With a header row, the header is row 0.
  const rowNumber = (record: number) => (args.headerRow ? record : record + 1);
  const parsed = parseRecords(text, args.delimiter);
  if (typeof parsed === "number") {
    throw new StepError("csvQuote", "a double quote is in the wrong place", rowNumber(parsed));
  }

  const records = parsed;
  let names: string[] = [];
  if (args.headerRow) {
    const header = records.shift();
    if (!header) throw new StepError("csvHeaderInvalid", "the input has no header row");
    const seen = new Set<string>();
    for (const name of header) {
      if (name === "") throw new StepError("csvHeaderInvalid", "a header name is empty");
      if (seen.has(name)) throw new StepError("csvHeaderInvalid", `the header name ${name} appears twice`);
      seen.add(name);
    }
    names = header;
  }

  let width: number | undefined = args.headerRow ? names.length : undefined;
  const rows: Cell[][] = [];
  for (const record of records) {
    width ??= record.length;
    if (record.length !== width) {
      const row = rows.length + 1;
      throw new StepError(
        "csvRowLength",
        `row ${row} has ${record.length} values, but the table has ${width} fields`,
        row,
      );
    }
    rows.push(record);
  }

  if (!args.headerRow) {
    names = Array.from({ length: width ?? 0 }, (_, i) => `field_${i + 1}`);
  }
  const table: Table = { fields: names.map((name) => ({ name, type: "string" })), rows };
  return { value: { kind: "table", table }, failures: [] };
}

type State = "start" | "unquoted" | "quoted" | "afterQuote";

/** Splits CSV text into records of values. On a quoting error, returns the 0-based record index. */
function parseRecords(text: string, delimiter: string): string[][] | number {
  const records: string[][] = [];
  let record: string[] = [];
  let value = "";
  let state: State = "start";

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const lineEnd = c === "\n" || (c === "\r" && text[i + 1] === "\n");
    if (state === "quoted") {
      if (c === '"') state = "afterQuote";
      else value += c;
      continue;
    }
    if (state === "afterQuote" && c === '"') {
      value += '"';
      state = "quoted";
      continue;
    }
    if (state === "afterQuote" && c !== delimiter && !lineEnd) return records.length;
    if (state === "unquoted" && c === '"') return records.length;
    if (state === "start" && c === '"') {
      state = "quoted";
      continue;
    }
    if (c === delimiter) {
      record.push(value);
      value = "";
      state = "start";
    } else if (lineEnd) {
      if (c === "\r") i++;
      record.push(value);
      records.push(record);
      record = [];
      value = "";
      state = "start";
    } else {
      value += c;
      state = "unquoted";
    }
  }

  if (state === "quoted") return records.length;
  // Nothing after the last line end: no further record.
  if (!(state === "start" && record.length === 0)) {
    record.push(value);
    records.push(record);
  }
  return records;
}
