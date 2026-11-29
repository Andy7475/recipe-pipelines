//! Step errors and recipe errors. See `conformance/README.md` for the codes.

use std::fmt;

/// Every error code a runtime can report.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ErrorCode {
    // Recipe errors.
    RecipeInvalid,
    RecipeVersionUnsupported,
    CatalogueUnsupported,
    // Step errors.
    OperationUnknown,
    ValueTypeMismatch,
    ArgumentInvalid,
    FieldNotFound,
    FieldExists,
    FieldTypeMismatch,
    ConversionFailure,
    CsvInvalidUtf8,
    CsvRowLength,
    CsvHeaderInvalid,
    CsvQuote,
}

impl ErrorCode {
    /// The code as it is written in run output.
    pub fn as_str(self) -> &'static str {
        match self {
            ErrorCode::RecipeInvalid => "recipeInvalid",
            ErrorCode::RecipeVersionUnsupported => "recipeVersionUnsupported",
            ErrorCode::CatalogueUnsupported => "catalogueUnsupported",
            ErrorCode::OperationUnknown => "operationUnknown",
            ErrorCode::ValueTypeMismatch => "valueTypeMismatch",
            ErrorCode::ArgumentInvalid => "argumentInvalid",
            ErrorCode::FieldNotFound => "fieldNotFound",
            ErrorCode::FieldExists => "fieldExists",
            ErrorCode::FieldTypeMismatch => "fieldTypeMismatch",
            ErrorCode::ConversionFailure => "conversionFailure",
            ErrorCode::CsvInvalidUtf8 => "csvInvalidUtf8",
            ErrorCode::CsvRowLength => "csvRowLength",
            ErrorCode::CsvHeaderInvalid => "csvHeaderInvalid",
            ErrorCode::CsvQuote => "csvQuote",
        }
    }
}

/// A step that cannot produce output. The run stops at that step.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct StepError {
    pub code: ErrorCode,
    pub row: Option<usize>,
    pub field: Option<String>,
    pub message: String,
}

impl StepError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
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
        StepError::new(ErrorCode::ArgumentInvalid, message)
    }

    pub fn field_not_found(field: &str) -> Self {
        StepError::new(
            ErrorCode::FieldNotFound,
            format!("field {field} does not exist"),
        )
        .at_field(field)
    }
}

impl fmt::Display for StepError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}

/// A recipe file that cannot be read as a recipe. No step runs.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RecipeError {
    pub code: ErrorCode,
    pub message: String,
}

impl RecipeError {
    pub fn new(code: ErrorCode, message: impl Into<String>) -> Self {
        RecipeError {
            code,
            message: message.into(),
        }
    }

    pub fn invalid(message: impl Into<String>) -> Self {
        RecipeError::new(ErrorCode::RecipeInvalid, message)
    }
}

impl fmt::Display for RecipeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code.as_str(), self.message)
    }
}
