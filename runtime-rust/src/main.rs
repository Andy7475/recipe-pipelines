//! `recipe run <recipe-file> <csv-file>`: runs a recipe file and writes the run output JSON to stdout.
//!
//! Exit codes: 0 on success, 1 on a step error, 2 on a recipe error or bad usage.

use std::fs;
use std::process::ExitCode;

const USAGE: &str = "usage: recipe run <recipe-file> <csv-file>";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [command, recipe_path, input_path] = args.as_slice() else {
        eprintln!("{USAGE}");
        return ExitCode::from(2);
    };
    if command != "run" {
        eprintln!("unknown command {command}\n{USAGE}");
        return ExitCode::from(2);
    }
    let recipe = match fs::read_to_string(recipe_path) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("cannot read recipe file {recipe_path}: {e}");
            return ExitCode::from(2);
        }
    };
    let input = match fs::read(input_path) {
        Ok(bytes) => bytes,
        Err(e) => {
            eprintln!("cannot read input file {input_path}: {e}");
            return ExitCode::from(2);
        }
    };
    let outcome = recipe_runtime::run_recipe(&recipe, &input);
    println!(
        "{}",
        serde_json::to_string_pretty(&outcome.to_json()).expect("JSON output")
    );
    ExitCode::from(outcome.exit_code() as u8)
}
