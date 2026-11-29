# recipe-pipelines

Data pipelines built from tested operations. You build a pipeline in a browser editor. The editor saves it as a recipe file. The same recipe file then runs in other languages in production, starting with Rust.

The idea uses CyberChef's model: an operation takes an input and some arguments and gives an output, and a recipe is a list of operations. This project is a new app. It is not a fork of CyberChef.

The design is in [docs/whitepaper.md](docs/whitepaper.md).

## Status

Design only. No code yet. The first milestone is a prototype with:

- a browser editor (Vite and TypeScript),
- a Rust command-line program that runs the same recipe file,
- a shared catalogue of operation definitions, with JSON Schema for the arguments,
- a shared set of conformance test cases that both must pass.

The prototype reads one CSV file and has four operations: `csv.read@1`, `field.rename@1`, `field.convert@1` and `field.replace@1`.
