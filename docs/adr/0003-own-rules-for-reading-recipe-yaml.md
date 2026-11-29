# Recipe files are read with our own rules for values, not a YAML library's

Each runtime parses recipe files with a different YAML library, and the libraries disagree about what an unquoted value means. For example, `serde_norway` reads `02` as a string, while the npm `yaml` package reads it as the number 2. Both read `2.0` as a number, but Rust then crashed on it, because it expected a whole number. The two runtimes ran the same file differently, which breaks the main rule of the project. So each runtime uses its YAML library only to find the structure of the file (mappings, lists, and values with their quoting style). It then reads each value with the same small set of rules:

- A quoted value is a string.
- An unquoted value is null (`null`, `~` or nothing), `true`, `false`, an integer (`0` or `-?[1-9][0-9]*`, with absolute value at most 2^53 - 1), or else a string. So `2.0`, `1e0`, `02`, `0x2`, `yes` and `-0` are strings.
- Tags, anchors, aliases, keys that are not text, duplicate keys, more than one document, and characters that YAML does not allow in a file (such as DEL and the C1 control characters) are recipe errors.

The limit of 2^53 - 1 is the largest integer a JavaScript number holds exactly. The Rust runtime uses `yaml-rust2`, whose parser reports each value's text and quoting style. The TypeScript runtime uses the `yaml` package with its failsafe schema, which leaves every value as text. The recipe cases in `conformance/recipes/` cover each rule.

## Considered options

- Trust each library and add conformance cases for every difference found: there is no end to the list, and some differences (such as `02`) cannot be configured away.
- Accept only JSON recipe files: JSON parsers agree far more often, but recipe files are meant to be read in code review, and YAML is easier to read.
