// Values that pass between steps. Every value here can be copied to and from a Web Worker.

export type FieldTypeName = "string" | "integer" | "decimal" | "boolean" | "date";

/** A field: a name and a field type. A decimal field also has a scale. */
export interface Field {
  name: string;
  type: FieldTypeName;
  scale?: number;
}

/**
 * One value in a row. The field type says how to read it:
 * string → string; integer → bigint; decimal → canonical text with exactly `scale` digits after the point;
 * boolean → boolean; date → "YYYY-MM-DD"; null in a field of any type.
 */
export type Cell = string | bigint | boolean | null;

export interface Table {
  fields: Field[];
  rows: Cell[][];
}

export type Value = { kind: "bytes"; bytes: Uint8Array } | { kind: "table"; table: Table };

/** One value that a step could not convert and that became null. */
export interface Failure {
  row: number;
  field: string;
  value: string;
}

export function fieldIndex(table: Table, name: string): number {
  return table.fields.findIndex((f) => f.name === name);
}

/** Returns "YYYY-MM-DD" if the date exists in the calendar, otherwise null. */
export function isoDate(year: number, month: number, day: number): string | null {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || year < 1 || year > 9999 || day < 1 || day > daysInMonth) {
    return null;
  }
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}
