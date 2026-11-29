# Conformance cases

Every runtime must pass every case in this directory. The rules behind the cases are in [../docs/prototype-spec.md](../docs/prototype-spec.md). The terms are defined in [../CONTEXT.md](../CONTEXT.md).

There are two kinds of case:

- An **operation case** tests one operation. It is one YAML file in a directory named after the operation, for example `field.rename/new-name-exists.yaml`.
- A **recipe case** tests a whole recipe. It is a directory under `recipes/`, holding three files: `recipe.yaml`, `input.csv` and `expected.json`.

Always put strings in quotes in case files. YAML reads `1` as a number and `"1"` as a string, and the case must say which one it means.

## Operation case

```yaml
description: An empty cell is the empty string, not null.
op: csv.read@1
args: { delimiter: ",", headerRow: true }
input:
  text: "a,b\n1,\n"
expect:
  fields: [{ name: "a", type: "string" }, { name: "b", type: "string" }]
  rows: [["1", ""]]
  failures: []
```

- `op`: the operation ID and major version.
- `args`: the full argument object. Write every argument out. A runtime never fills in a default.
- `input`: one of the following.
  - `text`: UTF-8 text, given to the operation as bytes.
  - `base64`: bytes, for cases about the bytes themselves (byte order mark, invalid UTF-8).
  - `fields` and `rows`: a table, in the same form as the output.
- `expect`: one of the following.
  - The output: `fields`, `rows` and `failures`.
  - `error`: the step error, for example `{ code: "fieldNotFound", field: "dob" }`.

## Recipe case

- `recipe.yaml`: a recipe file.
- `input.csv`: the bytes given to the first step.
- `expected.json`: the run output. In a run output, each failure and each step error also has `step`.

Runtimes read recipe files with the value rules in [ADR 0003](../docs/adr/0003-own-rules-for-reading-recipe-yaml.md), not with their YAML library's rules. The cases named `number-*`, `recipe-version-*`, `yaml-*`, `control-character-*` and `plain-words-are-strings` test those rules.

## Values

A table is written as `fields` and `rows`. Each row is an array in field order.

| Field type | Field entry | Value |
| --- | --- | --- |
| string | `{ "name": "a", "type": "string" }` | `"Ana"` |
| integer | `{ "name": "a", "type": "integer" }` | `"1"` (a string, see ADR 0002) |
| decimal | `{ "name": "a", "type": "decimal", "scale": 2 }` | `"12.50"` (a string, exactly `scale` digits after the point) |
| boolean | `{ "name": "a", "type": "boolean" }` | `true` or `false` |
| date | `{ "name": "a", "type": "date" }` | `"1990-04-12"` |
| null | (any) | `null` |

When the output value is bytes, not a table, it is written as `{ "bytes": "<base64>", "failures": [] }`. This happens only for a recipe with no enabled steps.

## Failures

Each conversion failure that became null is listed as `{ "row": 3, "field": "dob", "value": "30/07/2001" }`. In a run output it also has `"step"`.

## Errors

An error is compared by its `code` and its location keys (`step`, `row`, `field`). A runtime may add a `message` for people to read, but `message` is never compared.

`step` and `row` count from 1. Row 1 is the first data row. In `csv.read` with a header row, the header is row 0.

| Code | Kind | Location keys |
| --- | --- | --- |
| `recipeInvalid` | recipe error | (none) |
| `recipeVersionUnsupported` | recipe error | (none) |
| `catalogueUnsupported` | recipe error | (none) |
| `operationUnknown` | step error | `step` |
| `valueTypeMismatch` | step error | `step` |
| `argumentInvalid` | step error | `step` |
| `fieldNotFound` | step error | `step`, `field` |
| `fieldExists` | step error | `step`, `field` |
| `fieldTypeMismatch` | step error | `step`, `field` |
| `conversionFailure` | step error | `step`, `row`, `field` |
| `csvInvalidUtf8` | step error | `step` |
| `csvRowLength` | step error | `step`, `row` |
| `csvHeaderInvalid` | step error | `step` |
| `csvQuote` | step error | `step`, `row` |

In an operation case there is no recipe, so `step` is left out.
