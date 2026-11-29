//! Reading recipe files.

use serde_json::Value as Json;

use crate::catalogue;
use crate::error::{ErrorCode, RecipeError};
use crate::yaml::read_yaml;

/// The only recipe file format version this runtime reads.
pub const FORMAT_VERSION: i64 = 1;

#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    pub op: String,
    pub args: Json,
    pub disabled: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Recipe {
    pub name: String,
    pub catalogue: String,
    pub steps: Vec<Step>,
}

/// Reads a recipe file. JSON is also YAML, so a JSON recipe file reads the same way.
pub fn parse_recipe(text: &str) -> Result<Recipe, RecipeError> {
    let json = read_yaml(text).map_err(RecipeError::invalid)?;
    if !json.is_object() {
        return Err(RecipeError::invalid("the recipe file must be a mapping"));
    }
    if let Some(version) = json["recipe"].as_i64()
        && version != FORMAT_VERSION
    {
        return Err(RecipeError {
            code: ErrorCode::RecipeVersionUnsupported,
            message: format!(
                "recipe format version {version} is not supported; this runtime reads version {FORMAT_VERSION}"
            ),
        });
    }
    if let Some(problem) = catalogue::recipe_problem(&json) {
        return Err(RecipeError::invalid(problem));
    }
    let catalogue = json["catalogue"].as_str().unwrap().to_string();
    if !catalogue::supports(&catalogue) {
        return Err(RecipeError {
            code: ErrorCode::CatalogueUnsupported,
            message: format!("catalogue {catalogue} is not supported by this runtime"),
        });
    }
    let steps = json["steps"]
        .as_array()
        .unwrap()
        .iter()
        .map(|step| Step {
            op: step["op"].as_str().unwrap().to_string(),
            args: step["args"].clone(),
            disabled: step["disabled"].as_bool().unwrap(),
        })
        .collect();
    Ok(Recipe {
        name: json["name"].as_str().unwrap().to_string(),
        catalogue,
        steps,
    })
}
