//! Tests for the `recipe` command-line program: its stdout JSON and its exit codes.

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::Value as Json;

fn recipe_case(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../conformance/recipes")
        .join(name)
}

fn run(args: &[&Path]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_recipe"))
        .arg("run")
        .args(args)
        .output()
        .unwrap()
}

fn run_case(name: &str) -> Output {
    let dir = recipe_case(name);
    run(&[&dir.join("recipe.yaml"), &dir.join("input.csv")])
}

fn stdout_json(output: &Output) -> Json {
    serde_json::from_slice(&output.stdout).expect("stdout is JSON")
}

#[test]
fn success_writes_the_run_output_and_exits_0() {
    let output = run_case("read-csv-only");
    assert_eq!(output.status.code(), Some(0));
    let json = stdout_json(&output);
    assert_eq!(json["rows"], serde_json::json!([["1", "Ana"]]));
}

#[test]
fn step_error_writes_the_error_and_exits_1() {
    let output = run_case("step-error-names-its-step");
    assert_eq!(output.status.code(), Some(1));
    let json = stdout_json(&output);
    assert_eq!(json["error"]["code"], "valueTypeMismatch");
    assert_eq!(json["error"]["step"], 2);
    assert!(json["error"]["message"].is_string());
}

#[test]
fn recipe_error_writes_the_error_and_exits_2() {
    let output = run_case("recipe-version-unsupported");
    assert_eq!(output.status.code(), Some(2));
    assert_eq!(
        stdout_json(&output)["error"]["code"],
        "recipeVersionUnsupported"
    );
}

#[test]
fn missing_arguments_print_usage_and_exit_2() {
    let output = Command::new(env!("CARGO_BIN_EXE_recipe")).output().unwrap();
    assert_eq!(output.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&output.stderr).contains("usage: recipe run"));
    assert!(output.stdout.is_empty());
}

#[test]
fn unreadable_file_is_reported_and_exits_2() {
    let dir = recipe_case("read-csv-only");
    let output = run(&[&dir.join("recipe.yaml"), &dir.join("no-such-file.csv")]);
    assert_eq!(output.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&output.stderr).contains("no-such-file.csv"));
}
