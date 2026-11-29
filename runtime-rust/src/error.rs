//! Step errors and recipe errors. See `conformance/README.md` for the codes.

use std::fmt;

/// A step that cannot produce output. The run stops at that step.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StepError {
    pub code: &'static str,
    pub row: Option<usize>,
    pub field: Option<String>,
    pub message: String,
}

impl StepError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        StepError {
            code,
            row: None,
            field: None,
            message: message.into(),
        }
    }

    pub fn at_row(mut self, row: usize) -> Self {
        self.row = Some(row);
        self
    }

    pub fn at_field(mut self, field: impl Into<String>) -> Self {
        self.field = Some(field.into());
        self
    }

    pub fn argument_invalid(message: impl Into<String>) -> Self {
        StepError::new("argumentInvalid", message)
    }

    pub fn field_not_found(field: &str) -> Self {
        StepError::new("fieldNotFound", format!("field {field} does not exist")).at_field(field)
    }
}

impl fmt::Display for StepError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}

/// A recipe file that cannot be read as a recipe. No step runs.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecipeError {
    pub code: &'static str,
    pub message: String,
}

impl RecipeError {
    pub fn invalid(message: impl Into<String>) -> Self {
        RecipeError {
            code: "recipeInvalid",
            message: message.into(),
        }
    }
}

impl fmt::Display for RecipeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}
