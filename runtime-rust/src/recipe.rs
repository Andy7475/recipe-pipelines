//! Reading recipe files.

use serde_json::Value as Json;

use crate::catalogue;
use crate::error::RecipeError;

/// The only recipe file format version this runtime reads.
pub const FORMAT_VERSION: u64 = 1;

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

/// Reads a recipe file (YAML or JSON).
pub fn parse_recipe(text: &str) -> Result<Recipe, RecipeError> {
    // Parse to a YAML value first: unlike a JSON value, it rejects duplicate keys.
    let yaml: serde_norway::Value = serde_norway::from_str(text)
        .map_err(|e| RecipeError::invalid(format!("the recipe file is not valid YAML: {e}")))?;
    let json: Json = serde_json::to_value(&yaml).map_err(|e| {
        RecipeError::invalid(format!("the recipe file cannot be read as JSON: {e}"))
    })?;
    if !json.is_object() {
        return Err(RecipeError::invalid("the recipe file must be a mapping"));
    }
    if let Some(version) = json["recipe"].as_u64()
        && version != FORMAT_VERSION
    {
        return Err(RecipeError {
            code: "recipeVersionUnsupported",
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
            code: "catalogueUnsupported",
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
