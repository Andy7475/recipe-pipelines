# Integers and decimals are JSON strings in conformance output

Conformance cases compare each runtime's output as JSON. In that JSON, we write integer and decimal values as strings (`"1"`, `"12.50"`), not as JSON numbers. Integers are 64-bit, and TypeScript's `JSON.parse` loses precision above 2^53. Decimals have a fixed scale, and a JSON number such as `12.50` would lose its trailing zero when parsed. The table's schema gives each field's type, so a string such as `"1"` cannot be read the wrong way.

## Considered options

- JSON numbers, with a parser in each test harness that handles large numbers: this works, but every new runtime and tool must remember to use such a parser. A plain JSON parser would then give wrong results without any warning.
