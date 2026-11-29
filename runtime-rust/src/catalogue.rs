//! The catalogue, built into the program from `catalogue/` at compile time.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde_json::Value as Json;

const CATALOGUE_JSON: &str = include_str!("../../catalogue/catalogue.json");
const RECIPE_SCHEMA: &str = include_str!("../../catalogue/recipe.schema.json");

/// Argument schemas, by operation reference. Every operation in `catalogue.json` must be listed here.
const ARGUMENT_SCHEMAS: &[(&str, &str)] = &[
    (
        "csv.read@1",
        include_str!("../../catalogue/operations/csv.read@1.schema.json"),
    ),
    (
        "field.convert@1",
        include_str!("../../catalogue/operations/field.convert@1.schema.json"),
    ),
    (
        "field.replace@1",
        include_str!("../../catalogue/operations/field.replace@1.schema.json"),
    ),
    (
        "field.rename@1",
        include_str!("../../catalogue/operations/field.rename@1.schema.json"),
    ),
];

/// One operation in the catalogue.
pub struct Operation {
    pub reference: String,
    pub input: String,
    pub output: String,
    arguments: jsonschema::Validator,
}

impl Operation {
    /// Checks arguments against the operation's argument schema.
    pub fn argument_problem(&self, args: &Json) -> Option<String> {
        self.arguments
            .iter_errors(args)
            .next()
            .map(|e| format!("{} (at {})", e, e.instance_path()))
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
            let schema_text = ARGUMENT_SCHEMAS
                .iter()
                .find(|(r, _)| *r == reference)
                .unwrap_or_else(|| panic!("no argument schema built in for {reference}"))
                .1;
            let schema: Json = serde_json::from_str(schema_text).expect("schema is valid JSON");
            let arguments = jsonschema::validator_for(&schema)
                .unwrap_or_else(|e| panic!("bad argument schema for {reference}: {e}"));
            let operation = Operation {
                reference: reference.clone(),
                input: entry["input"].as_str().unwrap().to_string(),
                output: entry["output"].as_str().unwrap().to_string(),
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

fn parse_version(text: &str) -> Option<(u32, u32)> {
    let (major, minor) = text.split_once('.')?;
    let all_digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if !all_digits(major) || !all_digits(minor) {
        return None;
    }
    Some((major.parse().ok()?, minor.parse().ok()?))
}

/// Looks up an operation by reference, for example `csv.read@1`.
pub fn operation(reference: &str) -> Option<&'static Operation> {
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
    catalogue()
        .recipe_schema
        .iter_errors(recipe)
        .next()
        .map(|e| format!("{} (at {})", e, e.instance_path()))
}
