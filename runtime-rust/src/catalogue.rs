//! The catalogue, built into the program from `catalogue/` at compile time.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde_json::Value as Json;

use crate::ops::{IMPLEMENTATIONS, Implementation};
use crate::text::is_ascii_digits;
use crate::value::ValueType;

const CATALOGUE_JSON: &str = include_str!("../../catalogue/catalogue.json");
const RECIPE_SCHEMA: &str = include_str!("../../catalogue/recipe.schema.json");

/// One operation in the catalogue, with the code that runs it.
pub(crate) struct Operation {
    pub input: ValueType,
    pub implementation: &'static Implementation,
    arguments: jsonschema::Validator,
}

impl Operation {
    /// Checks arguments against the operation's argument schema.
    pub fn argument_problem(&self, args: &Json) -> Option<String> {
        first_problem(&self.arguments, args)
    }
}

struct Catalogue {
    name: String,
    major: u32,
    minor: u32,
    operations: HashMap<String, Operation>,
    recipe_schema: jsonschema::Validator,
}

fn catalogue() -> &'static Catalogue {
    static CATALOGUE: OnceLock<Catalogue> = OnceLock::new();
    CATALOGUE.get_or_init(|| {
        let json: Json =
            serde_json::from_str(CATALOGUE_JSON).expect("catalogue.json is valid JSON");
        let version = json["version"].as_str().expect("catalogue version");
        let (major, minor) = parse_version(version).expect("catalogue version is major.minor");
        let mut operations = HashMap::new();
        for entry in json["operations"].as_array().expect("operations array") {
            let reference = format!("{}@{}", entry["id"].as_str().unwrap(), entry["version"]);
            let implementation = IMPLEMENTATIONS
                .iter()
                .find(|i| i.reference == reference)
                .unwrap_or_else(|| {
                    panic!("{reference} is in the catalogue but has no implementation")
                });
            let schema: Json =
                serde_json::from_str(implementation.argument_schema).expect("schema is valid JSON");
            let arguments = jsonschema::validator_for(&schema)
                .unwrap_or_else(|e| panic!("bad argument schema for {reference}: {e}"));
            let input = ValueType::from_name(entry["input"].as_str().unwrap())
                .unwrap_or_else(|| panic!("{reference} has an unknown input value type"));
            let operation = Operation {
                input,
                implementation,
                arguments,
            };
            operations.insert(reference, operation);
        }
        let recipe_schema: Json =
            serde_json::from_str(RECIPE_SCHEMA).expect("recipe schema is valid JSON");
        Catalogue {
            name: json["name"].as_str().unwrap().to_string(),
            major,
            minor,
            operations,
            recipe_schema: jsonschema::validator_for(&recipe_schema).expect("valid recipe schema"),
        }
    })
}

/// The first schema error, as a message that says where it is.
fn first_problem(validator: &jsonschema::Validator, instance: &Json) -> Option<String> {
    validator
        .iter_errors(instance)
        .next()
        .map(|e| format!("{} (at {})", e, e.instance_path()))
}

fn parse_version(text: &str) -> Option<(u32, u32)> {
    let (major, minor) = text.split_once('.')?;
    if !is_ascii_digits(major) || !is_ascii_digits(minor) {
        return None;
    }
    Some((major.parse().ok()?, minor.parse().ok()?))
}

/// Looks up an operation by reference, for example `csv.read@1`.
pub(crate) fn operation(reference: &str) -> Option<&'static Operation> {
    catalogue().operations.get(reference)
}

/// Whether this runtime can run recipes written for catalogue `name@major.minor`.
pub fn supports(reference: &str) -> bool {
    let catalogue = catalogue();
    let Some((name, version)) = reference.split_once('@') else {
        return false;
    };
    let Some((major, minor)) = parse_version(version) else {
        return false;
    };
    name == catalogue.name && major == catalogue.major && minor <= catalogue.minor
}

/// Checks a recipe file's structure against `recipe.schema.json`.
pub fn recipe_problem(recipe: &Json) -> Option<String> {
    first_problem(&catalogue().recipe_schema, recipe)
}
