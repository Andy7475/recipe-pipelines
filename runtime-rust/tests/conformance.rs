//! Runs every case in `conformance/` against the Rust runtime.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::Value as Json;

fn conformance_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../conformance")
}

fn sorted_entries(dir: &Path) -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = fs::read_dir(dir)
        .unwrap_or_else(|e| panic!("cannot read {}: {e}", dir.display()))
        .map(|entry| entry.unwrap().path())
        .collect();
    paths.sort();
    paths
}

/// `message` is for people to read and is never compared.
fn without_message(mut value: Json) -> Json {
    if let Some(error) = value.get_mut("error").and_then(Json::as_object_mut) {
        error.remove("message");
    }
    value
}

fn report(kind: &str, count: usize, failures: &[String]) {
    assert!(count > 0, "no {kind} cases found");
    assert!(
        failures.is_empty(),
        "{} of {count} {kind} cases failed:\n\n{}",
        failures.len(),
        failures.join("\n\n")
    );
}

#[test]
fn operation_cases() {
    let mut count = 0;
    let mut failures = Vec::new();
    for dir in sorted_entries(&conformance_dir()) {
        if !dir.is_dir() || dir.ends_with("recipes") {
            continue;
        }
        for file in sorted_entries(&dir) {
            if file.extension().is_none_or(|ext| ext != "yaml") {
                continue;
            }
            count += 1;
            let text = fs::read_to_string(&file).unwrap();
            let case: Json = serde_norway::from_str(&text)
                .unwrap_or_else(|e| panic!("{}: bad case file: {e}", file.display()));
            let input = recipe_runtime::json::decode_input(&case["input"])
                .unwrap_or_else(|e| panic!("{}: bad input: {e}", file.display()));
            let op = case["op"].as_str().expect("op must be a string");
            let result = recipe_runtime::run_operation(op, &case["args"], input);
            let actual = without_message(recipe_runtime::json::encode_operation_result(&result));
            if actual != case["expect"] {
                failures.push(format!(
                    "{}\n  expected: {}\n  actual:   {}",
                    file.display(),
                    case["expect"],
                    actual
                ));
            }
        }
    }
    report("operation", count, &failures);
}

#[test]
fn recipe_cases() {
    let mut count = 0;
    let mut failures = Vec::new();
    for dir in sorted_entries(&conformance_dir().join("recipes")) {
        if !dir.is_dir() {
            continue;
        }
        count += 1;
        let recipe = fs::read_to_string(dir.join("recipe.yaml")).unwrap();
        let input = fs::read(dir.join("input.csv")).unwrap();
        let expected: Json =
            serde_json::from_str(&fs::read_to_string(dir.join("expected.json")).unwrap())
                .unwrap_or_else(|e| panic!("{}: bad expected.json: {e}", dir.display()));
        let actual = without_message(recipe_runtime::run_recipe(&recipe, &input).to_json());
        if actual != expected {
            failures.push(format!(
                "{}\n  expected: {}\n  actual:   {}",
                dir.display(),
                expected,
                actual
            ));
        }
    }
    report("recipe", count, &failures);
}
