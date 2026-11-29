# The Java runtime runs the Rust runtime as WebAssembly

The whitepaper recommends writing each operation once, in Rust, and compiling it for each target (its "option A"). We follow it for Java. `runtime-wasm/` compiles the Rust runtime to a WebAssembly module (target `wasm32-wasip1`) with four exported functions. `runtime-java/` runs that module in the JVM with [Chicory](https://github.com/dylibso/chicory), a WebAssembly engine written in Java. No operation is written again in Java. The Java tests run every conformance case through the module, so the JVM is checked against the same cases as the other runtimes.

## Considered options

- A native Java port of every operation, like the TypeScript runtime: it is faster and easier to debug in Java, but every operation, the CSV parser and the YAML value rules (ADR 0003) are written a third time, and each port can drift.
- Wasmtime through its Java bindings: it is faster than an interpreter, but it needs a native library for each platform. Chicory needs nothing outside the JVM.

## Consequences

- **The JVM needs `--add-modules jdk.incubator.vector`.** `jsonschema` depends on `bytecount`, which on WebAssembly always counts characters with SIMD instructions for strings of 16 bytes or more, whatever the compiler flags. Chicory's default interpreter cannot run SIMD, so the Java runtime uses Chicory's `SimdInterpreterMachine`, which uses the JDK's incubator Vector API. The JVM prints a warning about the incubator module on stderr. The `runtime-java/recipe` script and the Maven test setup pass the flag.
- **The module is built without link-time optimisation.** With LTO, LLVM spreads SIMD instructions through about 600 functions, and Chicory's SIMD interpreter then reads memory out of bounds. Without LTO, one function uses SIMD and every case passes. Check this again when Chicory or Rust is upgraded.
- **Start-up takes about 1.5 seconds**, because Chicory interprets the 4.5 MB module. Chicory's build-time compiler, which turns the module into JVM bytecode, is the next step if speed matters.
