//! `field.rename@1`: gives a field a new name. The field keeps its position, type and values.

use serde_json::Value as Json;

use super::{OperationOutput, table_input};
use crate::error::StepError;
use crate::value::Value;

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let mut table = table_input(input);
    let field = args["field"].as_str().unwrap();
    let new_name = args["newName"].as_str().unwrap();
    let index = table
        .field_index(field)
        .ok_or_else(|| StepError::field_not_found(field))?;
    if new_name != field && table.field_index(new_name).is_some() {
        return Err(StepError::new(
            "fieldExists",
            format!("a field named {new_name} already exists"),
        )
        .at_field(new_name));
    }
    table.fields[index].name = new_name.to_string();
    Ok(OperationOutput::new(Value::Table(table)))
}
