# Prototype spec

This file records the decisions for the first prototype. The goals and the reasons behind the design are in [whitepaper.md](whitepaper.md). The terms used here are defined in [../CONTEXT.md](../CONTEXT.md). If this file and the whitepaper disagree, this file is correct for the prototype.

## Scope

- Input: one CSV file.
- Operations: `csv.read@1`, `field.rename@1`, `field.convert@1`, `field.replace@1`.
- Runtimes: the TypeScript runtime (inside the editor) and the Rust runtime (a command-line program).
- Out of scope: breakpoints, datetime and time zones, streaming, the Java runtime, compiling operations to WASM.

## Repository layout

```
catalogue/
  catalogue.json                 operations: id, version, kind, side effects, input and output value types
  operations/<op>.schema.json    argument schema for each operation, e.g. field.convert@1.schema.json
  recipe.schema.json             schema for the recipe file
conformance/
  README.md                      case format
  <op>/*.yaml                    operation cases, e.g. field.convert/date-invalid.yaml
  recipes/                       recipe cases: recipe file, CSV file, expected output
editor/                          Vite + TypeScript, npm
  src/runtime/                   the TypeScript runtime: values, catalogue, YAML reading, recipe, run, ops/
  src/editor/                    the recipe checker and the recipe file writer (no DOM)
  src/ui/                        the page, argument forms, and the Web Worker (worker.ts)
  test/                          conformance.test.ts, checker.test.ts, recipeFile.test.ts
runtime-rust/
  src/main.rs                    the recipe command
  src/lib.rs  src/run.rs  src/recipe.rs  src/yaml.rs  src/catalogue.rs  src/json.rs  src/ops/
  tests/conformance.rs  tests/cli.rs
```

- Both runtimes read `catalogue/` and `conformance/` from the repository root. Neither keeps its own copy in the source tree.
- The editor copies the catalogue in at build time, so each editor build has one fixed catalogue version.
- A later Java runtime goes in `runtime-java/`.

## Build order

1. `catalogue/` and `conformance/`: about 20 operation cases and the example recipe case. Write the cases before any runtime exists.
2. The Rust runtime, until it passes every case.
3. The TypeScript runtime, until it passes the same cases.
4. The editor UI, on top of the TypeScript runtime.
5. A GitHub Actions workflow that runs both conformance suites on every push.

## Recipe file

```yaml
recipe: 1
name: clean-people
catalogue: core@0.1
steps:
  - op: csv.read@1
    args: { delimiter: ",", headerRow: true }
    disabled: false
  - op: field.rename@1
    args: { field: full_name, newName: name }
    disabled: false
```

- Top-level keys: `recipe`, `name`, `catalogue` and `steps`, and no others. The `input`, `output` and `errors` blocks from the whitepaper are added only when an operation needs them.
- Each step has `op`, `args` and `disabled`.
- Every argument is written out, including defaults. A runtime never fills in a default.
- Field arguments store the field name, not its position.
- A disabled step is skipped by every runtime and ignored by the type checker.
- The editor writes recipe files in one fixed form: fixed key order, fixed quoting, every argument present. Loading and saving a file the editor wrote gives exactly the same bytes. A file edited by hand gives the same recipe, but comments and formatting may be lost.
- Every runtime reads values with the same rules, not its YAML library's rules ([ADR 0003](adr/0003-own-rules-for-reading-recipe-yaml.md)):
  - A quoted value is a string.
  - An unquoted value is null (`null`, `~` or nothing), `true`, `false`, an integer (`0` or `-?[1-9][0-9]*`, at most 2^53 - 1 either way), or else a string. So `2.0`, `02` and `yes` are strings.
  - Tags, anchors, aliases, duplicate keys, keys that are not text, more than one document, and characters YAML does not allow in a file are recipe errors.
- The editor escapes DEL, the C1 control characters, U+FFFE and U+FFFF in strings, so every runtime can read every file it writes.
- `recipe` must be the integer 1. Another integer is `recipeVersionUnsupported`. Any other value is `recipeInvalid`.

## Catalogue versions

- The prototype catalogue is `core@0.1`. Both runtimes include the same version.
- A runtime gives a recipe error if the recipe's catalogue major version differs from its own, or if the recipe's minor version is higher than its own.

## Argument schemas

- Use only these keywords: `type`, `enum`, `const`, `required`, `properties`, `additionalProperties`, `items`, `minLength`, `minimum`, `maximum`, `default`, and `allOf` with `if`/`then`/`else`. The `false` schema marks an argument that is not allowed, for example `scale` when `to` is not `decimal`. UI hints go in `x-ui`, which runtimes ignore. `default` is only for the editor: runtimes never fill in defaults.
- Every schema has `additionalProperties: false` and lists every argument in `required`. An unknown or missing argument is then an `argumentInvalid` step error.
- Conformance cases include `argumentInvalid` cases, so the two runtimes' validators are tested against each other.

## Field types

| Field type | Meaning | Written in output JSON |
| --- | --- | --- |
| `string` | Text | `"Ana"` |
| `integer` | 64-bit signed whole number (TypeScript uses `BigInt`) | `"1"` |
| `decimal` | Exact decimal with a fixed scale | `"12.50"`, always exactly `scale` digits after the point |
| `boolean` | True or false | `true` / `false` |
| `date` | Calendar date, no time, no time zone | `"1990-04-12"` |
| null | No value, in a field of any type | `null` |

Integers and decimals are JSON strings ([ADR 0002](adr/0002-numbers-as-strings-in-conformance-json.md)). Null and the empty string are different values.

## Operations

### `csv.read@1` (bytes → table)

Arguments: `delimiter`, `headerRow`.

- RFC 4180 quoting: double quotes, `""` for a quote inside a quoted value, line breaks allowed inside quotes.
- Input must be UTF-8. A leading byte order mark is removed.
- Rows may end with `\n` or `\r\n`.
- Every field has field type `string`. No types are inferred.
- An empty cell is the empty string, not null.
- With `headerRow: false`, fields are named `field_1`, `field_2` and so on, counting from 1.
- Step errors: `csvInvalidUtf8`; `csvRowLength` (a row has a different number of cells from the header); `csvHeaderInvalid` (a header name is empty or duplicated); `csvQuote` (bad quoting).

### `field.rename@1` (table → table)

Arguments: `field`, `newName`.

- Field names are compared exactly and are case-sensitive. Any non-empty string is a valid name.
- The field keeps its position.
- Renaming a field to its own name is allowed and changes nothing.
- Step errors: `fieldNotFound`; `fieldExists` (`newName` is already used); `argumentInvalid` (`newName` is `""`).

### `field.convert@1` (table → table)

Arguments: `field`, `to` (`integer`, `decimal`, `boolean`, `date`), `scale` (decimal only), `dateFormat` (date only), `trueValues` and `falseValues` (boolean only), `onFailure` (`stop` or `setNull`), `onEmptyString` (`setNull` or `fail`).

- Converts only from a `string` field. Any other field type is a `fieldTypeMismatch` step error.
- No step trims spaces.
- Text rules:
  - Integer: `-?[0-9]+`. Leading zeros are allowed. No `+`, spaces or thousands separators. A value outside the 64-bit range is a conversion failure.
  - Decimal: `-?[0-9]+(\.[0-9]+)?`. Only `.` as the separator. No exponent. More digits after the point than `scale` is a conversion failure, with no rounding. Fewer digits are padded with zeros (`12.5` with scale 2 gives `12.50`).
  - Boolean: an exact, case-sensitive match against `trueValues` or `falseValues`. A value in neither list is a conversion failure. A value in both lists is an `argumentInvalid` step error.
  - Date: a strict match against `dateFormat`, which uses only the tokens `yyyy`, `MM`, `dd`, `M` and `d` ([ADR 0001](adr/0001-own-date-pattern-parser.md)). Any other token is an `argumentInvalid` step error. The date must exist, so `2001-02-30` fails.
- The empty string is handled by `onEmptyString`. With `setNull` it becomes null and is not a conversion failure. With `fail` it is a conversion failure.
- Other conversion failures are handled by `onFailure`. With `stop`, the first one is a `conversionFailure` step error. With `setNull`, the value becomes null and is added to the list of conversion failures.
- Editor defaults: `trueValues: ["true", "yes", "1"]`, `falseValues: ["false", "no", "0"]`, `onFailure: stop`, `onEmptyString: setNull`.

### `field.replace@1` (table → table)

Arguments: `field`, `find`, `replaceWith`, `match` (`whole` or `part`).

- Works only on a `string` field. Any other field type is a `fieldTypeMismatch` step error.
- The editor's default for `match` is `whole`.
- Null values pass through unchanged.
- With `match: whole`, `find: ""` matches empty strings.
- With `match: part`, `find: ""` is an `argumentInvalid` step error.

## Errors

- **Recipe error**: the file cannot be read as a recipe, so no step runs. Examples: YAML that does not parse, an unknown top-level key, an unsupported `recipe` format version, an unsupported catalogue version.
- **Step error**: a problem with a position in the recipe, so the run stops at that step. Examples: an unknown operation, a missing or invalid argument, a missing field, bad CSV, a conversion failure under `onFailure: stop`.
- Error codes: `argumentInvalid`, `fieldNotFound`, `fieldExists`, `fieldTypeMismatch`, `conversionFailure`, `csvInvalidUtf8`, `csvRowLength`, `csvHeaderInvalid`, `csvQuote`. Added during the build: `recipeInvalid`, `recipeVersionUnsupported` and `catalogueUnsupported` (recipe errors), and `operationUnknown` and `valueTypeMismatch` (step errors). The full table, with each code's location keys, is in [../conformance/README.md](../conformance/README.md).
- Errors are compared by code and location, never by message text.
- `step` and `row` count from 1. Row 1 is the first data row, not the header.

## Run output

```json
{
  "fields": [{ "name": "id", "type": "integer" }, { "name": "price", "type": "decimal", "scale": 2 }],
  "rows": [["1", "12.50"]],
  "failures": [{ "step": 4, "row": 3, "field": "dob", "value": "30/07/2001" }]
}
```

Or, when a step error stops the run:

```json
{ "error": { "code": "conversionFailure", "step": 4, "row": 3, "field": "dob" } }
```

- Each row is an array in field order. Rows are never objects, because object key order differs between languages.
- `failures` lists every conversion failure that became null under `onFailure: setNull`. This includes empty strings under `onEmptyString: fail`. Conformance cases compare it, together with the table.
- A decimal field's entry in `fields` carries its `scale`.
- When the last value is bytes, not a table, the output is `{ "bytes": "<base64>", "failures": [] }`. This happens only for a recipe with no enabled steps.

## Conformance cases

- **Operation case**: `op`, `args`, `input` and `expect` (either output or `error`).
  - For operations that take a table, `input` uses the table shape from Run output.
  - For `csv.read`, `input` is `{ text: "…" }`, or `{ base64: "…" }` for cases about bytes, such as a byte order mark or invalid UTF-8.
- **Recipe case**: a directory in `conformance/recipes/` holding `recipe.yaml`, `input.csv` and `expected.json`.
- The full case format is in [../conformance/README.md](../conformance/README.md).
- Cases are YAML.
- The Rust runtime runs them with `cargo test`. The TypeScript runtime runs them with the editor's test command.

## Rust command-line program

- `recipe run <recipe-file> <csv-file>` writes the run output JSON to stdout.
- Exit codes: 0 on success, 1 on a step error, 2 on a recipe error or bad usage.
- There is no `recipe test` command. The conformance cases run through `cargo test`.

## Editor

- Layout copied from CyberChef: operation list, recipe, input, output. The recipe runs in a Web Worker after every change.
- The editor runs the recipe on the whole input. The output pane shows the first 500 rows and the total row count.
- Field picker: a drop-down of the fields that exist before the step, each with its field type. For `field.convert` and `field.replace`, the picker shows only `string` fields.
- Type-aware arguments: `dateFormat` is shown only when `to` is `date`. `trueValues` and `falseValues` are shown only for `boolean`. `scale` is shown only for `decimal`.
- Broken references: a step that names a field that does not exist is marked invalid, for example "field full_name does not exist after step 2". The editor never changes later steps by itself.
- Each step shows the schema after it as a row of field chips (name and field type). The editor compares the schemas before and after the step position by position. It marks a changed name as "renamed" and a changed field type as "type changed".
- Conversion failures: the step shows a count, and the output table marks the affected cells.
- Output table: numbers right-aligned, booleans as `true`/`false`, dates in ISO format, null shown differently from the empty string.
- Clicking a step shows the table and schema after that step.

## Done when

- [x] The editor runs the example recipe on the example CSV and shows the typed output table.
- [x] The editor saves the recipe as YAML, and loading and saving it again gives the same bytes.
- [x] `recipe run` gives the same output JSON as the editor for the example recipe.
- [x] Both runtimes pass every case in `conformance/`.
