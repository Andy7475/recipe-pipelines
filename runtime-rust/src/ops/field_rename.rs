//! `field.rename@1`: gives a field a new name. The field keeps its position, type and values.

use serde::Deserialize;
use serde_json::Value as Json;

use super::{OperationOutput, find_field, read_args, table_input};
use crate::error::{ErrorCode, StepError};
use crate::value::Value;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    field: String,
    new_name: String,
}

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let Args { field, new_name } = read_args(args)?;
    let mut table = table_input(input);
    let index = find_field(&table, &field)?;
    if new_name != field && table.field_index(&new_name).is_some() {
        return Err(StepError::new(
            ErrorCode::FieldExists,
            format!("a field named {new_name} already exists"),
        )
        .at_field(new_name));
    }
    table.fields[index].name = new_name;
    Ok(OperationOutput::new(Value::Table(table)))
}
