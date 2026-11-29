# Recipe Pipelines

Data pipelines written as recipes: ordered lists of steps that a person builds in a browser editor and that other runtimes run with the same result. See `docs/whitepaper.md` for the design.

## Recipes

**Operation**:
An entry in the catalogue that turns one input value into one output value, named by ID and major version, for example `field.convert@1`.
_Avoid_: Function, transform, node, task

**Catalogue**:
The versioned list of all operations, with the JSON Schema for each operation's arguments.
_Avoid_: Registry, library

**Step**:
One use of an operation in a recipe, at a position, with its argument values.
_Avoid_: Node, stage, task

**Argument**:
A named input to an operation, given a value in each step that uses the operation.
_Avoid_: Ingredient, parameter, option

**Recipe**:
An ordered list of steps.
_Avoid_: Pipeline definition, flow, workflow

**Recipe file**:
The saved YAML or JSON form of a recipe.
_Avoid_: Config, recipe card

**Disabled step**:
A step that stays in the recipe but is skipped by every runtime.
_Avoid_: Commented-out step, muted step

## Running

**Runtime**:
Any program that runs a recipe: the TypeScript runtime, the Rust runtime, and the Java runtime (the Rust runtime compiled to WebAssembly and run in the JVM).
_Avoid_: Engine, executor, preview

**Editor**:
The browser app in which a person builds a recipe; it runs the recipe with the TypeScript runtime.
_Avoid_: Bench, workbench, UI

**Conversion failure**:
One value that a step could not convert. The step's arguments decide whether it stops the run or becomes null.
_Avoid_: Error, bad value

**Step error**:
A step that cannot produce output, so the run stops at that step.
_Avoid_: Failure, exception

**Recipe error**:
A recipe file that cannot be read as a recipe, so no step runs.
_Avoid_: Parse error, invalid recipe

## Conformance

**Conformance suite**:
The shared set of cases that every runtime must pass to claim it supports an operation version.
_Avoid_: Test suite, golden tests

**Operation case**:
A conformance case for one operation: arguments, an input value, and the expected output or step error.
_Avoid_: Unit test

**Recipe case**:
A conformance case for a whole recipe: a recipe file, an input file, and the expected output or error.
_Avoid_: Integration test, end-to-end test

## Data

**Value type**:
The kind of value that passes between steps: `bytes` or `table` in the prototype.
_Avoid_: Type (on its own), dish

**Table**:
A value made of a schema and a list of rows.
_Avoid_: Dataset, frame

**Field**:
A named position in every row of a table, with one field type. In the table view a field is shown as a column.
_Avoid_: Column, attribute, property

**Field type**:
The type of all values in one field: `string`, `integer`, `decimal`, `boolean` or `date`.
_Avoid_: Type (on its own), data type, column type

**Schema**:
The ordered list of a table's fields, each with a name and a field type.

**Integer**:
A whole number in the 64-bit signed range.

**Decimal**:
An exact decimal number with a fixed scale (the number of digits after the point), never a binary floating-point number.
_Avoid_: Float, number

**Scale**:
The fixed number of digits after the decimal point in a decimal field. It is part of the field type.
_Avoid_: Precision, decimal places

**Date**:
A calendar date with no time of day and no time zone.
_Avoid_: Datetime, timestamp

**Null**:
The absence of a value in a field. It is different from the empty string.
_Avoid_: Empty value, missing, blank

**Empty string**:
A string value with no characters, `""`. Read CSV gives this for an empty cell.
_Avoid_: Empty value, blank
