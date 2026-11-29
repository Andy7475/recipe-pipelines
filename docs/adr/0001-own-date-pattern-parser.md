# Date patterns use a fixed subset of Unicode tokens, parsed by our own code

`field.convert` takes a date format pattern, and every runtime must read the same pattern in the same way. Rust's `chrono` uses strftime tokens (`%Y-%m-%d`), Java uses Unicode tokens (`yyyy-MM-dd`) with its own rules, and JavaScript has no built-in parser for either. Each library parses its patterns slightly differently, so a recipe could give different results in different runtimes. We use Unicode-style tokens, limited to a fixed subset (`yyyy`, `MM`, `dd`, `M`, `d`), and each runtime parses them with a small parser of our own that matches strictly. A pattern with any other token is an argument error.

## Considered options

- strftime tokens, using `chrono` in Rust: this ties the meaning of a recipe to one library's behaviour.
- A fixed list of named formats (`iso`, `dmy-slash`): this is simpler, but every new format needs a new catalogue version.
