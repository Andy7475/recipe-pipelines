# CLAUDE.md

Read [docs/whitepaper.md](docs/whitepaper.md) before you change the design or start new work. It is an export of the Claude Doc "Recipes as Portable Pipelines" (https://claude.ai/artifact/Hp77LApnZeKxsm716UMicY). The doc is the source. The two diagrams (architecture and roadmap) are only in the doc.

## Key decisions

- **Fresh app, not a CyberChef fork.** Copy CyberChef's layout and vocabulary (operation, argument, recipe, input, output). Do not copy its code. If any code is copied, keep its Apache-2.0 notices and record where it came from.
- **Operations are named by ID and major version** in recipe files, for example `field.rename@1`. Never by display name.
- **Every argument is written out in the recipe file, including defaults.** A runtime must not fill in a default from its own code.
- **Field arguments store the field name**, not its position. Use "field", not "column" (see `CONTEXT.md`).
- **Read CSV does not infer types.** Every field starts as `string`, and an empty cell is the empty string, not null. Each type change is a visible `field.convert` step.
- Arguments and data types are described with JSON Schema. UI-only details go in an `x-ui` keyword that runtimes ignore.
- A shared conformance suite (operation, arguments, input, expected output) checks that every runtime gives the same result.

## Prototype scope

The full set of prototype decisions is in [docs/prototype-spec.md](docs/prototype-spec.md). Terms are defined in [CONTEXT.md](CONTEXT.md). Read both before building.

- Input: one CSV file.
- Operations: `csv.read@1`, `field.rename@1`, `field.convert@1` (target types `integer`, `decimal`, `boolean`, `date`), `field.replace@1` (match defaults to whole value).
- Runtimes: browser editor (Vite and TypeScript) and a Rust command-line program. The Java runtime runs the Rust runtime as WebAssembly in the JVM, with no operation code of its own ([ADR 0004](docs/adr/0004-java-runs-the-rust-runtime-as-webassembly.md)).

## Writing style

Use plain, literal prose: plain words, short sentences, no metaphors.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for Andy7475/recipe-pipelines, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
