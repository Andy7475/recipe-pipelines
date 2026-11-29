# recipe-pipelines

Data pipelines built from tested operations. You build a recipe in a browser editor. The editor saves it as a recipe file. The same recipe file then runs in other languages, starting with Rust.

The idea uses CyberChef's model: an operation takes an input and some arguments and gives an output, and a recipe is a list of operations. This project is a new app. It is not a fork of CyberChef.

- Design: [docs/whitepaper.md](docs/whitepaper.md)
- Prototype decisions: [docs/prototype-spec.md](docs/prototype-spec.md)
- Terms: [CONTEXT.md](CONTEXT.md)

## Status

The first prototype is built. It reads one CSV file and has four operations: `csv.read@1`, `field.rename@1`, `field.convert@1` and `field.replace@1`. The TypeScript, Rust and Java runtimes pass the same 82 operation cases and 31 recipe cases. The Java runtime has no operation code of its own: it runs the Rust runtime, compiled to WebAssembly, inside the JVM ([ADR 0004](docs/adr/0004-java-runs-the-rust-runtime-as-webassembly.md)).

## Layout

| Directory | What it holds |
| --- | --- |
| `catalogue/` | The catalogue (`core@0.1`): the operations, their argument schemas, and the recipe file schema |
| `conformance/` | Cases that every runtime must pass. The format is in [conformance/README.md](conformance/README.md) |
| `editor/` | The browser editor and the TypeScript runtime (Vite, TypeScript, npm) |
| `runtime-rust/` | The Rust runtime and the `recipe` command-line program |
| `runtime-wasm/` | The Rust runtime as a WebAssembly module, for hosts such as the JVM |
| `runtime-java/` | The Java runtime: runs the WebAssembly module with Chicory (Maven, Java 21) |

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

The Java runtime needs Java 21, Maven, and the Rust target `wasm32-wasip1` (`rustup target add wasm32-wasip1`). Maven builds the WebAssembly module with cargo:

```sh
cd runtime-java
mvn package        # builds the module, runs the conformance cases in the JVM, builds the jar
./recipe run ../conformance/recipes/whitepaper-example/recipe.yaml \
             ../conformance/recipes/whitepaper-example/input.csv
```

Both `recipe run` commands write the same run output JSON, byte for byte. They exit with 0 on success, 1 on a step error, and 2 on a recipe error or bad usage. The Java command also prints a warning about the JDK incubator Vector API on stderr (see ADR 0004).
