> Exported from the Claude Doc [Recipes as Portable Pipelines](https://claude.ai/artifact/Hp77LApnZeKxsm716UMicY) (revision 19). The two diagrams (architecture and roadmap) are only in the doc. In this file they are replaced by a one-line note.

# Recipes as Portable Pipelines

A whitepaper on using CyberChef's operation and recipe model as a cross-language data pipeline definition

Nov 29, 2026 · Andy L

## Summary

A recipe file written in a browser tool can define a production data pipeline, if three things are fixed first: a catalogue of operations with typed arguments, a typed data model for what passes between steps, and a shared test suite that every runtime must pass. The idea is sound. The main cost is not the UI or the file format. The main cost is keeping two or three implementations of every operation in agreement.

The proposal:

- **Author** pipelines in a new browser editor that copies CyberChef's layout and vocabulary. A user picks operations, sets their arguments (CyberChef calls these ingredients) and sees the output for sample input after every change.
- **Save** the recipe as a versioned JSON or YAML file. The file names each operation by a stable ID and version, and lists its arguments.
- **Run** the same file in a JVM or Rust runtime, where each operation is a function that takes typed input plus typed arguments and returns typed output.
- **Describe** every argument and every data type with JSON Schema, so that the editor, the file validator and the runtimes all read one definition.

The main recommendation is to write each operation once, in Rust, and compile it to WebAssembly (WASM) for the browser and the JVM, and to native code for Rust services. This changes the problem from "keep three implementations equal" to "build one implementation three times". Where an operation must be written separately per language, a conformance test suite of input, arguments and expected output decides whether the implementations agree.

The first milestone is a small prototype: a CSV file as input and four operations (read CSV, rename a column, convert a column's type, replace a value). Its purpose is to show the UI, how a user picks a column for each operation, and how types change from step to step (see Prototype).

## Problem

Most data pipelines are written as code, and the people who understand the data often cannot read that code. This causes four specific problems.

1. **Slow feedback.** A developer changes a transform, deploys it, runs it on real data and reads the logs. One change can take minutes or hours to check.
2. **No shared view.** An analyst and an engineer discuss a pipeline using a diagram that is not connected to the code. The diagram and the code drift apart.
3. **Rewrites between environments.** Logic is prototyped in a notebook or a script, then rewritten in Java or Rust for production. The rewrite is a new source of bugs, and the two versions are rarely tested against each other.
4. **Hidden parameters.** Settings such as a date format, a delimiter or a regular expression are spread through code. Reviewing them means reading the code.

CyberChef already solves the first, second and fourth problems for one kind of task: transforming a single piece of text or binary data in a browser. A user sees the effect of each step at once, the recipe is a readable list, and every parameter is a visible field. The question is whether that model can be extended to multi-record data and moved to production runtimes, which would also solve the third problem.

## The CyberChef model and what transfers

CyberChef has four concepts. Each one maps to a pipeline concept, but two of them need to be extended.

| CyberChef concept | Meaning in CyberChef | Pipeline equivalent | Change needed |
| --- | --- | --- | --- |
| Operation | A class with a name, input type, output type and `run(input, args)` | A pure function with a typed signature | Add a stable ID, a version and JSON Schemas for input, output and arguments |
| Argument (ingredient) | A typed field: string, number, boolean, option list, toggleString | A function parameter | Express each argument type as JSON Schema; keep the UI hints separately |
| Recipe | An ordered list of operations with argument values | A pipeline definition | Allow branches and joins later; keep the linear form as the default |
| Dish | The value between steps, with a type (string, byte array, number, JSON, file, HTML) | A typed value or a stream of typed records | Add record, table and stream types; add a schema per record type |

What transfers without change:

- **The vocabulary.** Operation, argument, recipe, input and output are easy to explain to non-programmers.
- **Step-by-step output.** The editor runs the recipe after every edit. With a sample of the data, this gives the same fast feedback for pipelines.
- **Breakpoints and disabled steps.** CyberChef can pause at a step or skip a step. Both are useful for debugging pipelines.
- **Flow control as operations.** CyberChef has `Fork`, `Merge`, `Jump`, `Label` and `Register`. These show that control flow can be expressed in a linear list, though not in a clear way (see Beyond linear recipes).

What does not transfer:

- **One value at a time.** A CyberChef recipe processes one Dish. Pipelines process many records, often more than fit in memory.
- **Loose types.** CyberChef converts between Dish types automatically. For example, a string input to a byte-array operation is converted to bytes. This is convenient in a browser and a source of silent errors in production. The pipeline runtime should convert only where the recipe states it.
- **JavaScript-only code.** Operation logic is in JavaScript classes. These cannot run in a JVM or Rust process without a JavaScript engine.
- **No side-effect rules.** Some CyberChef operations, and many CyberChefCloud operations, call external APIs. A pipeline runtime must know which operations are pure, which read external state and which write it, so that it can retry, cache and test them correctly.

## Proposed architecture

The system has five parts. The recipe file is the only thing that passes from authoring to production; everything else reads the operation catalogue.

*[Diagram: architecture. Editor, recipe file, three runtimes, one catalogue. See the doc.]*

The browser editor runs recipes with the same compiled operations as the production runtimes. A result seen in the bench is therefore produced by the same code that runs in production, not by a JavaScript copy of it.

- **Operation catalogue.** A versioned registry. Each entry has an ID, a version, a kind (`map`, `filter`, `aggregate` and so on), a side-effect class (`pure`, `reads`, `writes`), and JSON Schemas for arguments, input and output. It is data, published as a JSON file, so every tool can read it.
- **Operation code.** The functions themselves, one per operation version, with the signature `run(input, args) -> output | error`.
- **Browser editor.** A new web app with CyberChef's layout (operation list, recipe, input, output), reading its operation list from the catalogue and passing the typed values described in Type system between steps. See Fork or start fresh for why this is not a fork.
- **Recipe file.** Described in Recipe file format.
- **Runtimes.** Each runtime reads a recipe file, checks it against the catalogue, connects sources and sinks (files, queues, databases) and calls the operations in order. Sources and sinks are specific to each runtime; operations are not.

## Type system

JSON Schema (draft 2020-12) is a good choice for describing arguments and record shapes, with one limit: it describes JSON values, and pipelines also carry bytes, large integers, timestamps and streams. The proposal is to use JSON Schema for shapes and to add a small set of named types on top.

### Three layers

1. **Argument schemas.** Each operation publishes a JSON Schema for its arguments. The editor builds forms from it, the file validator checks recipe files against it, and the runtimes deserialise arguments with it. UI-only details (a field's label, help text, the order of fields, which option list to show) go in a separate `x-ui` keyword so that runtimes can ignore them.
2. **Value types.** These are the types of the data that passes between operations. A short, fixed list, close to CyberChef's Dish types:

| Type | Description | JSON Schema form |
| --- | --- | --- |
| `bytes` | Raw binary data | `{"type":"string","contentEncoding":"base64"}` in files; a byte buffer in memory |
| `text` | UTF-8 text | `{"type":"string"}` |
| `json` | Any JSON value | `{}` or a specific schema |
| `record<S>` | One object that matches schema S | S |
| `table<S>` | A finite list of records that match S | `{"type":"array","items":S}` |
| `stream<S>` | An unbounded sequence of records that match S | Not expressible; a runtime type only |

3. **Logical types.** JSON has no date, decimal or 64-bit integer type. Use `format` and a custom keyword for these, for example `{"type":"string","format":"date-time"}` and `{"type":"string","x-logical":"decimal","x-scale":2}`. Each runtime maps them to native types (`java.time.Instant`, `chrono::DateTime`, `BigDecimal`, `rust_decimal::Decimal`). Apache Arrow and Avro have well-tested lists of logical types that can be copied.

### Type checking between steps

Because every operation declares its input and output schema, the editor can check a recipe before it runs. If step 3 outputs `table<{name, age}>` and step 4 needs a field called `dob`, the editor marks step 4 as invalid and says which field is missing. This is the largest practical gain over CyberChef, where most type errors appear only at run time.

Some operations have an output schema that depends on their arguments. For example, `Select fields` with `[name, age]` outputs a record with only those fields. These operations need a schema function, `outputSchema(inputSchema, args)`, as well as a run function. The schema function must be implemented in the same place as the operation, or the editor and the runtime will disagree.

### Where JSON Schema is difficult

- Checking that one schema is compatible with another (subtyping) is not part of the standard and is hard in general. Restrict record schemas to a subset: objects, arrays, scalar types, `required`, `enum` and nullable fields. Avoid `oneOf`, `if/then` and `patternProperties` in record schemas. Allow the full language in argument schemas, where only validation is needed.
- Validating every record at run time is slow. Validate at the edges of the pipeline (input and output) and trust the declared types inside it.

## Recipe file format

The recipe file is the contract between the editor and the runtimes. It must be readable in a code review, stable across versions, and complete enough that a runtime needs no other information except the operation catalogue.

An example, in YAML (JSON is the same structure):

```yaml
recipe: 1                      # file format version
name: clean-customer-events
catalogue: core@2.3            # operation catalogue and its version
input:
  type: stream
  schema: { $ref: "schemas/raw-event.json" }
steps:
  - op: json.parse@1
  - op: record.rename@1
    args: { from: "cust_id", to: "customerId" }
  - op: time.parse@2
    args: { field: "ts", format: "yyyy-MM-dd'T'HH:mm:ssX", timezone: "UTC" }
  - op: record.filter@1
    args: { expression: "amount > 0" }
  - op: text.regexReplace@1
    args: { field: "email", pattern: "(?<=.).(?=[^@]*@)", replacement: "*" }
    disabled: false
  - op: record.select@1
    args: { fields: ["customerId", "ts", "amount", "email"] }
output:
  schema: { $ref: "schemas/clean-event.json" }
errors:
  policy: deadLetter           # failOnFirst | skip | deadLetter
```

Rules for the format:

- **Operations are named by ID and major version** (`time.parse@2`), never by display name. CyberChef recipes use display names such as `"To Base64"`, which break when an operation is renamed.
- **A major version changes when behaviour changes.** A new optional argument with a default that keeps the old behaviour is a minor change. A changed default is a major change. Old major versions stay in the catalogue until no recipe uses them.
- **Every argument is written out, including defaults.** A runtime must not fill in defaults from its own code, because two runtimes could have different defaults.
- **The file has its own JSON Schema.** CI validates recipe files in a pull request without running them.
- **Expressions are a contract too.** If operations accept expressions (`amount > 0`), choose one expression language with implementations in every runtime. [CEL](https://github.com/google/cel-spec) (Common Expression Language) has implementations in Go, Java, C++ and Rust, and is designed for this use. Do not invent a new one.
- **Regular expressions differ between languages.** JavaScript, Java and Rust's `regex` crate accept different syntax. The example above uses a lookbehind, which Rust's `regex` crate does not support. Either pick one dialect (for example RE2 syntax, which all three can run through libraries) or compile all regular expressions in one shared engine.

## Same recipe, same result

The value of the whole system depends on one property: a recipe gives the same output in the editor and in production. Without it, users stop trusting the editor and go back to testing in production. There are two ways to get this property, and they can be combined.

### Option A: one implementation, compiled to several targets

Write each operation in Rust. Compile it to:

- WASM, for the browser editor (running in a Web Worker, as CyberChef already does).
- WASM, for the JVM, run by a WASM runtime written in Java such as [Chicory](https://github.com/dylibso/chicory), or by Wasmtime through its Java bindings.
- Native code, for Rust services.

The [WebAssembly Component Model](https://component-model.bytecodealliance.org/) and its interface language, WIT, can describe each operation's function signature in a language-neutral way. This is close to what the operation catalogue needs.

The cost: data crosses the boundary between the host and WASM, and each crossing copies bytes. For record-at-a-time processing this can be slow. Pass batches of records (for example Arrow record batches) across the boundary, not single records.

### Option B: one specification, several implementations

Write each operation separately in JavaScript, Java and Rust, each using native libraries. This is faster at run time and easier to debug in each language, but every operation is written three times.

This option needs a **conformance test suite**: a directory of test cases, each with an operation ID and version, arguments, input and expected output (or expected error). Every runtime runs every case in CI. A runtime that fails a case cannot claim to support that operation version. The catalogue records which runtimes support which operations, and the editor warns when a recipe uses an operation that the target runtime does not support.

### Recommendation

Use option A by default. Use option B only for operations where a native library is much faster or where an operation must call a platform API, such as a JDBC connection. Both options need the conformance suite; in option A it tests the compiled output on each target.

### Sources of difference to test for

- Floating-point formatting (`1e21` vs `1000000000000000000000`).
- Unicode: case folding, normalisation (NFC vs NFD), and string length in UTF-16 units (JavaScript, Java) vs bytes or code points (Rust).
- Time zones and the tz database version.
- Regular expression dialects.
- Map key order in JSON output.
- Integer overflow and 64-bit integers in JavaScript (`Number` has 53 bits of precision).

## Beyond linear recipes

A linear list of steps covers many pipelines: parse, clean, enrich, filter, write. Real pipelines also need the features below. Each one should be added only when a real recipe needs it.

| Need | Proposed form | Notes |
| --- | --- | --- |
| Per-record vs whole-dataset operations | Each operation declares its kind: `map` (one record in, one out), `flatMap` (one in, zero or more out), `filter`, or `aggregate` (all records in, one or more out) | The runtime can stream `map`, `flatMap` and `filter` steps, and must buffer or window for `aggregate` steps |
| Branching | A `branch` step with named sub-recipes, each with a condition | Replaces CyberChef's `Jump` and `Label`, which are hard to read |
| Joining two inputs | A recipe with named inputs, and a `join` step that refers to them by name | At this point the recipe is a graph, not a list. The file can still list steps in order, each naming its inputs |
| Windows and time | `window` arguments on `aggregate` steps: tumbling, sliding or session, with a size and an event-time field | Copy the definitions from Apache Beam or Flink; do not design new ones |
| Errors | A per-recipe policy (fail, skip, dead letter), with per-step overrides | Dead-letter records keep the step ID, the error and the input record |
| Side effects | Each operation declares `pure`, `reads` or `writes` | Only `pure` steps are cached or retried freely. `writes` steps need idempotency keys or must run once |
| Secrets | Arguments of type `secretRef`, holding a name, never a value | Each runtime resolves the name from its own secret store. The editor resolves it from the signed-in user |

The editor should still show a graph recipe as a list where possible. A list is easier to read than a graph for most pipelines, which have one main path and a few side branches.

## User interfaces

A typed catalogue makes several UIs possible from the same data. Each one reads the catalogue and the recipe file; none of them needs its own model of the pipeline.

- **Recipe bench (the CyberChef layout).** Operation list on the left, recipe in the middle, input and output on the right. The input is a sample: the first N records of a file, or records pasted by hand. The output pane shows a table when the value is `table<S>`, not raw JSON. Clicking a step shows the data after that step.
- **Schema-driven argument forms.** Forms are generated from each operation's argument schema, as CyberChef already does from its argument list. A field that names a record field (for example `field: "ts"`) shows a drop-down of the fields available at that step, taken from the type checker.
- **Schema view per step.** Next to each step, the schema of its output, with fields added, removed or changed by that step marked. This lets a reviewer see what a step does without running it.
- **Graph view.** The same recipe drawn as a graph, for recipes with branches and joins. Editing stays in the list view; the graph is for reading.
- **Diff view for pull requests.** A rendered diff of two recipe versions: steps added, removed or reordered, and arguments changed. This is more useful to a reviewer than a text diff of YAML.
- **Run history.** For each production run: record counts per step, error counts, dead-letter samples and run time. A dead-letter record can be opened in the bench as sample input, so a user can reproduce the failure in the editor.
- **Phone layout.** CyberChefCloud already has a phone layout for running saved recipes. The same layout can run a saved pipeline on a small input or show run history.

The bench is the most important of these. It is the reason to copy CyberChef's layout rather than build on an existing pipeline tool.

## Related work

Several existing tools share parts of this idea. None of them combines a step-by-step browser bench with one recipe file that runs in several languages. The descriptions below are from general knowledge, not from pages checked for this paper; check current features before relying on them.

| Tool | What it shares | How this proposal differs |
| --- | --- | --- |
| Apache Beam | One pipeline model that runs on several engines (Dataflow, Flink, Spark); SDKs in Java, Python and Go | Pipelines are written as code. No visual editor and no portable config file for whole pipelines (Beam YAML exists, but has no bench) |
| Apache NiFi | Visual editor; processors with typed properties | Flows run only in NiFi's Java runtime. The editor shows flow structure, not data after each step |
| Benthos / Redpanda Connect | Pipelines defined in a YAML config; a catalogue of processors; Bloblang for mapping | One runtime (Go). No browser editor with per-step output |
| dbt | Transformations defined as files and reviewed in pull requests; strong testing culture | SQL only, run inside a warehouse |
| Node-RED | Visual flow editor; nodes with typed config | JavaScript only; designed for events and devices, not typed data |
| KNIME | Visual workflows of typed nodes with data preview | Desktop application; workflows run in KNIME's own runtime |
| WASM Component Model / WASI | Language-neutral function interfaces (WIT) | A mechanism, not a pipeline tool. It is a candidate for how operations are packaged (see Same recipe, same result) |

The closest match is Benthos-style config files combined with a CyberChef-style bench. A practical test of this proposal is whether it is easier to build than adding a per-step preview to one of these tools.

## Risks and assessment

### Assessment

The idea is worth building. The operation, argument and recipe model is simple enough for non-programmers and precise enough to run in production, and JSON Schema is a reasonable base for the types. The parts that are new and hard are agreement between runtimes and the move from single values to records and streams. The parts that are already solved are the editor layout and the config file.

It is most useful where the same transforms are used by many pipelines and reviewed by people who are not programmers: data cleaning, format conversion, redaction, enrichment and validation. It is less useful for pipelines that are mostly joins and aggregations, where SQL is already a clear language.

### Risks

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Runtimes disagree on an edge case | The editor shows one result and production gives another | Single Rust implementation through WASM; conformance suite in CI for every runtime |
| The catalogue grows into a programming language | Recipes become as hard to read as code, with less tooling | Keep operations small and named; allow a `script` operation only as a last resort, and mark recipes that use it |
| Performance in the JVM through WASM | Throughput below a native Java pipeline | Pass record batches, not single records; measure early on one large pipeline; allow native Java for slow operations |
| JSON Schema subtyping is hard | The type checker gives wrong or confusing results | Restrict record schemas to a small subset |
| Sample data in the editor is not representative | A recipe passes in the editor and fails on real data | Sample from production (with redaction), and open dead-letter records in the bench |
| Sensitive data in the browser | Samples of personal data are loaded into a browser tab | Run the bench against redacted samples; keep processing client-side, as CyberChef does |
| Licensing | CyberChef is Apache-2.0. Any code copied from it must keep its notices | Keep the Apache-2.0 licence and notices; record which code came from CyberChef |

### Open questions

- Is the main target batch (files, tables) or streaming (Kafka, Pub/Sub)? The answer changes the first runtime and the first operations.
- Which runtime is needed first in production, Java or Rust?
- Do cloud operations (from CyberChefCloud) belong in the core catalogue, or in a separate catalogue of `reads` and `writes` operations?
- Who owns the catalogue and approves new operation versions?

## Fork or start fresh

Start fresh, and copy CyberChef's layout and vocabulary rather than its code. The prototype exists to test tables, column pickers and type flow, and these are the parts CyberChef does not have.

| What the prototype needs | In CyberChef today | Effect of forking |
| --- | --- | --- |
| Output shown as a table of rows and columns | Input and output are text editors (CodeMirror); there is no table view | Must be built either way |
| A typed value between steps with a schema (column names and types) | The Dish holds one value with one of a fixed set of types, and converts between them automatically | Dish, and every operation that uses it, must be changed or bypassed |
| Argument fields that depend on earlier steps (a column drop-down) | Argument fields are fixed per operation and do not read earlier steps | The recipe and argument UI must be changed |
| Type checking before a run | Errors appear at run time | Must be built either way |
| A recipe file with operation IDs and versions | Recipes use display names, for example `"To Base64"` | Must be changed |
| A small number of operations | Several hundred single-value operations, with their build steps, tests and dependencies | Must be removed or carried |

A fork gives a working page on day one, but almost every part the prototype tests would be rewritten, and the rest of the codebase (Webpack and Grunt build, Node 18 constraint, several hundred operations) has to be kept building. A new app with a modern build (for example Vite with TypeScript) and four operations is smaller than the fork would be after the rewrite.

What to copy from CyberChef:

- The four-pane layout and the drag-and-drop recipe list.
- The vocabulary: operation, argument, recipe, input, output.
- Running the recipe in a Web Worker after every change, and showing the result at once.
- Breakpoints and disabled steps.
- The licence notices for any code that is copied (Apache-2.0).

A fork becomes the better choice later only if the goal changes to "CyberChef plus tables", where the existing single-value operations are the main value.

## Prototype

The prototype answers three UI questions: how a user picks the column for an operation, how the type of each column is shown as it changes from step to step, and what the output table looks like. It does not test scale, streaming or production runtimes.

### Input

One CSV file, loaded by drag and drop or pasted as text. Example:

```csv
id,full_name,sex,dob,is_member
1,Ana Silva,F,1990-04-12,1
2,Ben Okoro,M,1985-11-03,0
3,Chris Lee,,2001-07-30,1
```

`Read CSV` does not guess types. Every column starts as `string`, so each type change is a visible step in the recipe.

### Operations

| Operation | Input → output | Arguments | Example |
| --- | --- | --- | --- |
| `csv.read@1` | `bytes` → `table` | delimiter, header row (yes/no) | Text above → 3 rows, 5 string columns |
| `field.rename@1` | `table` → `table` | column, new name | `full_name` → `name` |
| `field.convert@1` | `table` → `table` | column, target type (`integer`, `decimal`, `boolean`, `date`), date format, true values, false values, on failure (stop / set empty) | `dob` string → date with format `yyyy-MM-dd`; `is_member` `1`/`0` → boolean |
| `field.replace@1` | `table` → `table` | column, find, replace with, match (whole value / part of value) | `sex`: `M` → `MALE` |

`field.replace` should default to **whole value**. With "part of value", replacing `M` with `MALE` also changes `MALE` to `MALEALE` if the recipe runs on data that was already converted. A regular expression mode and a lookup-table `map` operation can come later.

### Type flow for the example recipe

| After step | id | name | sex | dob | is\_member |
| --- | --- | --- | --- | --- | --- |
| 1. Read CSV | string | full\_name: string | string | string | string |
| 2. Rename `full_name` → `name` | string | **string** (renamed) | string | string | string |
| 3. Convert `id` → integer | **integer** | string | string | string | string |
| 4. Convert `dob` → date | integer | string | string | **date** | string |
| 5. Convert `is_member` → boolean | integer | string | string | date | **boolean** |
| 6. Replace `sex` `M` → `MALE` | integer | string | string | date | boolean |

The editor shows this information next to each step: a row of column chips (name and type), with the columns that the step changed marked.

### UI decisions to test

- **Column picker.** The column argument is a drop-down of the columns that exist at that step, with each column's type, taken from the schema of the step before. The recipe file stores the column name, not its position.
- **Broken references.** If a user renames `full_name` in step 2, a later step that still names `full_name` is marked invalid, with the message "column full\_name does not exist after step 2". Decide whether the editor offers to update the later steps automatically.
- **Type-aware arguments.** `field.convert` shows the date format field only when the target type is `date`, and the true/false value fields only for `boolean`.
- **Conversion failures.** When a value cannot be converted (for example `dob` = `30/07/2001` with format `yyyy-MM-dd`), the output table highlights the cell and the step shows a count of failed values. The "on failure" argument decides whether the run stops or the cell is set empty.
- **Output table.** Typed values are shown by type: numbers right-aligned, booleans as true/false, dates in ISO format, empty values shown differently from empty strings.
- **Step output.** Clicking a step shows the table and schema after that step.

### Done when

- [ ] The editor runs the example recipe on the example CSV and shows the typed output table.
- [ ] The recipe saves as a YAML file and loads again unchanged.
- [ ] A Rust command-line program reads the same YAML file and CSV and writes the same output (compared as JSON).
- [ ] Both implementations pass one shared set of about 20 test cases (operation, arguments, input, expected output).

The operations are small enough to write in both TypeScript and Rust for the prototype. This also tests the conformance suite from Same recipe, same result. Compiling the Rust operations to WASM for the browser can wait until the operation set grows.

## Roadmap

The plan has four phases. The first gate is the most important: if the browser and a Rust process do not give the same output for the same recipe, nothing after it is worth building.

*[Diagram: roadmap. 4 phases, 3 gates. See the doc.]*

Phase 1 deliberately excludes CyberChef's existing operations. Most of them work on single text or byte values, and porting them is a large task that does not test the new ideas. Add them later, starting with the ones that pipelines need most (encodings, hashing, date parsing, regular expressions). The CyberChefCloud operations belong in phase 4 as `reads` and `writes` operations, once side effects, secrets and retries are defined.
