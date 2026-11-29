//! Operations, and running one operation on one value.
//!
//! `IMPLEMENTATIONS` is the one list of operations this runtime has. Adding an operation means adding
//! it to `catalogue/catalogue.json`, writing its argument schema, and adding one entry here.

mod csv_read;
mod date_pattern;
mod field_convert;
mod field_rename;
mod field_replace;

use serde::de::DeserializeOwned;
use serde_json::Value as Json;

use crate::catalogue;
use crate::error::{ErrorCode, StepError};
use crate::value::{Failure, FieldType, Table, Value};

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

type Run = fn(&Json, Value) -> Result<OperationOutput, StepError>;

/// One operation this runtime implements: its reference, its argument schema, and its code.
pub(crate) struct Implementation {
    pub reference: &'static str,
    pub argument_schema: &'static str,
    run: Run,
}

macro_rules! implementation {
    ($reference:literal, $module:ident) => {
        Implementation {
            reference: $reference,
            argument_schema: include_str!(concat!(
                "../../../catalogue/operations/",
                $reference,
                ".schema.json"
            )),
            run: $module::run,
        }
    };
}

pub(crate) const IMPLEMENTATIONS: &[Implementation] = &[
    implementation!("csv.read@1", csv_read),
    implementation!("field.rename@1", field_rename),
    implementation!("field.convert@1", field_convert),
    implementation!("field.replace@1", field_replace),
];

/// Runs one operation, named by reference (`csv.read@1`), on one input value.
pub fn run_operation(
    reference: &str,
    args: &Json,
    input: Value,
) -> Result<OperationOutput, StepError> {
    let operation = catalogue::operation(reference).ok_or_else(|| {
        StepError::new(
            ErrorCode::OperationUnknown,
            format!("operation {reference} is not in the catalogue"),
        )
    })?;
    if input.value_type() != operation.input {
        return Err(StepError::new(
            ErrorCode::ValueTypeMismatch,
            format!(
                "{reference} needs {} input, but the input is {}",
                operation.input.name(),
                input.value_type().name()
            ),
        ));
    }
    if let Some(problem) = operation.argument_problem(args) {
        return Err(StepError::argument_invalid(problem));
    }
    (operation.implementation.run)(args, input)
}

/// Reads arguments that have already passed the argument schema into the operation's own type.
fn read_args<T: DeserializeOwned>(args: &Json) -> Result<T, StepError> {
    serde_json::from_value(args.clone()).map_err(|e| StepError::argument_invalid(e.to_string()))
}

/// The table inside a value whose type the dispatch has already checked.
fn table_input(input: Value) -> Table {
    match input {
        Value::Table(table) => table,
        Value::Bytes(_) => unreachable!("input type is checked before run"),
    }
}

/// The position of a field, or a `fieldNotFound` step error.
fn find_field(table: &Table, name: &str) -> Result<usize, StepError> {
    table
        .field_index(name)
        .ok_or_else(|| StepError::field_not_found(name))
}

/// The position of a string field, or a `fieldNotFound` or `fieldTypeMismatch` step error.
fn find_string_field(table: &Table, name: &str, reference: &str) -> Result<usize, StepError> {
    let index = find_field(table, name)?;
    if table.fields[index].field_type != FieldType::String {
        return Err(StepError::new(
            ErrorCode::FieldTypeMismatch,
            format!("field {name} is not a string field; {reference} works only on string fields"),
        )
        .at_field(name));
    }
    Ok(index)
}
