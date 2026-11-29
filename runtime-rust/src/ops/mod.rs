//! Operations, and running one operation on one value.

mod csv_read;
mod date_pattern;
mod field_convert;
mod field_rename;
mod field_replace;

use serde_json::Value as Json;

use crate::catalogue;
use crate::error::StepError;
use crate::value::{Failure, Table, Value};

/// What one operation produces: a value, and the conversion failures that became null.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct OperationOutput {
    pub value: Value,
    pub failures: Vec<Failure>,
}

impl OperationOutput {
    pub fn new(value: Value) -> Self {
        OperationOutput {
            value,
            failures: Vec::new(),
        }
    }
}

/// Runs one operation, named by reference (`csv.read@1`), on one input value.
pub fn run_operation(
    reference: &str,
    args: &Json,
    input: Value,
) -> Result<OperationOutput, StepError> {
    let operation = catalogue::operation(reference).ok_or_else(|| {
        StepError::new(
            "operationUnknown",
            format!("operation {reference} is not in the catalogue"),
        )
    })?;
    if input.type_name() != operation.input {
        return Err(StepError::new(
            "valueTypeMismatch",
            format!(
                "{reference} needs {} input, but the input is {}",
                operation.input,
                input.type_name()
            ),
        ));
    }
    if let Some(problem) = operation.argument_problem(args) {
        return Err(StepError::argument_invalid(problem));
    }
    match reference {
        "csv.read@1" => csv_read::run(args, input),
        "field.rename@1" => field_rename::run(args, input),
        "field.convert@1" => field_convert::run(args, input),
        "field.replace@1" => field_replace::run(args, input),
        _ => unreachable!("{reference} is in the catalogue but has no implementation"),
    }
}

/// The table inside a value whose type the dispatch has already checked.
fn table_input(input: Value) -> Table {
    match input {
        Value::Table(table) => table,
        Value::Bytes(_) => unreachable!("input type is checked before run"),
    }
}
