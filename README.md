# recipe-pipelines

Data pipelines built from tested operations. You build a pipeline in a browser editor. The editor saves it as a recipe file. The same recipe file then runs in other languages, starting with Rust.

The idea uses CyberChef's model: an operation takes an input and some arguments and gives an output, and a recipe is a list of operations. This project is a new app. It is not a fork of CyberChef.

- Design: [docs/whitepaper.md](docs/whitepaper.md)
- Prototype decisions: [docs/prototype-spec.md](docs/prototype-spec.md)
- Terms: [CONTEXT.md](CONTEXT.md)

## Status

The first prototype is built. It reads one CSV file and has four operations: `csv.read@1`, `field.rename@1`, `field.convert@1` and `field.replace@1`. Both runtimes pass the same 82 operation cases and 16 recipe cases.

## Layout

| Directory | What it holds |
| --- | --- |
| `catalogue/` | The catalogue (`core@0.1`): the operations, their argument schemas, and the recipe file schema |
| `conformance/` | Cases that every runtime must pass. The format is in [conformance/README.md](conformance/README.md) |
| `editor/` | The browser editor and the TypeScript runtime (Vite, TypeScript, npm) |
| `runtime-rust/` | The Rust runtime and the `recipe` command-line program |

## Running it

The editor:

```sh
cd editor
npm install
npm run dev        # open the printed address, then click "Load example"
npm test           # conformance cases, recipe checker and recipe file tests
```

The Rust runtime:

```sh
cd runtime-rust
cargo test         # conformance cases and command-line tests
cargo run -q -- run ../conformance/recipes/whitepaper-example/recipe.yaml \
                    ../conformance/recipes/whitepaper-example/input.csv
```

`recipe run` writes the run output as JSON. It exits with 0 on success, 1 on a step error, and 2 on a recipe error or bad usage.
