// Date patterns for field.convert@1: a fixed subset of Unicode tokens, parsed by our own code (ADR 0001).
// Tokens: yyyy, MM, M, dd, d. Every other ASCII letter is an error. Any other character must appear in
// the value as it is. Patterns and values are read as Unicode code points, as the Rust runtime does.

import { isoDate } from "../value";

type Part =
  | { kind: "year" }
  | { kind: "month"; exact: boolean }
  | { kind: "day"; exact: boolean }
  | { kind: "literal"; char: string };

export class DatePattern {
  private constructor(private readonly parts: Part[]) {}

  /** Reads a pattern. Throws an Error that says what is wrong with it. */
  static parse(pattern: string): DatePattern {
    const chars = Array.from(pattern);
    const parts: Part[] = [];
    const counts = { year: 0, month: 0, day: 0 };
    let i = 0;
    while (i < chars.length) {
      const c = chars[i];
      if (!/^[A-Za-z]$/.test(c)) {
        parts.push({ kind: "literal", char: c });
        i += 1;
        continue;
      }
      let run = 0;
      while (chars[i + run] === c) run += 1;
      let part: Part;
      if (c === "y" && run === 4) part = { kind: "year" };
      else if (c === "M" && run <= 2) part = { kind: "month", exact: run === 2 };
      else if (c === "d" && run <= 2) part = { kind: "day", exact: run === 2 };
      else throw new Error(`${c.repeat(run)} is not a supported date pattern part; use yyyy, MM, M, dd or d`);
      counts[part.kind] += 1;
      parts.push(part);
      i += run;
    }
    if (counts.year !== 1 || counts.month !== 1 || counts.day !== 1) {
      throw new Error("the date pattern must have a year, a month and a day, each once");
    }
    return new DatePattern(parts);
  }

  /** Reads a date that matches the whole pattern and exists in the calendar. Returns "YYYY-MM-DD" or null. */
  parseDate(text: string): string | null {
    const chars = Array.from(text);
    let pos = 0;
    const digits = (min: number, max: number): number | null => {
      let count = 0;
      while (count < max && /^[0-9]$/.test(chars[pos + count] ?? "")) count += 1;
      if (count < min) return null;
      const value = Number(chars.slice(pos, pos + count).join(""));
      pos += count;
      return value;
    };
    let year: number | null = null;
    let month: number | null = null;
    let day: number | null = null;
    for (const part of this.parts) {
      switch (part.kind) {
        case "literal":
          if (chars[pos] !== part.char) return null;
          pos += 1;
          break;
        case "year":
          if ((year = digits(4, 4)) === null) return null;
          break;
        case "month":
          if ((month = digits(part.exact ? 2 : 1, 2)) === null) return null;
          break;
        case "day":
          if ((day = digits(part.exact ? 2 : 1, 2)) === null) return null;
          break;
      }
    }
    if (pos !== chars.length) return null;
    return isoDate(year!, month!, day!);
  }
}
