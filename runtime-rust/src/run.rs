//! Running a whole recipe.

use serde_json::{Value as Json, json};

use crate::error::{RecipeError, StepError};
use crate::json::{encode_failure, encode_step_error, encode_value};
use crate::ops::run_operation;
use crate::recipe::parse_recipe;
use crate::value::{Failure, Value};

/// The result of running a recipe.
#[derive(Clone, Debug, PartialEq)]
pub enum RunOutcome {
    /// Every step ran. `failures` holds each conversion failure that became null, with its step number.
    Done {
        value: Value,
        failures: Vec<(usize, Failure)>,
    },
    /// A step error stopped the run at step `step` (counted from 1).
    StepError { step: usize, error: StepError },
    /// The recipe file could not be read. No step ran.
    RecipeError(RecipeError),
}

impl RunOutcome {
    /// The run output JSON (see `conformance/README.md`).
    pub fn to_json(&self) -> Json {
        match self {
            RunOutcome::Done { value, failures } => {
                let mut out = encode_value(value);
                let failures = failures
                    .iter()
                    .map(|(step, f)| encode_failure(f, Some(*step)))
                    .collect();
                out.insert("failures".into(), failures);
                Json::Object(out)
            }
            RunOutcome::StepError { step, error } => encode_step_error(error, Some(*step)),
            RunOutcome::RecipeError(error) => {
                json!({ "error": { "code": error.code.as_str(), "message": error.message } })
            }
        }
    }

    /// The exit code of `recipe run`: 0 on success, 1 on a step error, 2 on a recipe error.
    pub fn exit_code(&self) -> i32 {
        match self {
            RunOutcome::Done { .. } => 0,
            RunOutcome::StepError { .. } => 1,
            RunOutcome::RecipeError(_) => 2,
        }
    }
}

/// Reads a recipe file and runs it on the input bytes.
pub fn run_recipe(recipe_text: &str, input: &[u8]) -> RunOutcome {
    let recipe = match parse_recipe(recipe_text) {
        Ok(recipe) => recipe,
        Err(error) => return RunOutcome::RecipeError(error),
    };
    let mut value = Value::Bytes(input.to_vec());
    let mut failures = Vec::new();
    for (index, step) in recipe.steps.iter().enumerate() {
        let number = index + 1;
        if step.disabled {
            continue;
        }
        match run_operation(&step.op, &step.args, value) {
            Ok(output) => {
                value = output.value;
                failures.extend(output.failures.into_iter().map(|f| (number, f)));
            }
            Err(error) => {
                return RunOutcome::StepError {
                    step: number,
                    error,
                };
            }
        }
    }
    RunOutcome::Done { value, failures }
}
