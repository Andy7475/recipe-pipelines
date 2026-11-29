//! `field.replace@1`: replaces a whole value, or every occurrence of a text in a value, in a string field.

use serde_json::Value as Json;

use super::{OperationOutput, table_input};
use crate::error::StepError;
use crate::value::{Cell, FieldType, Value};

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let mut table = table_input(input);
    let name = args["field"].as_str().unwrap();
    let find = args["find"].as_str().unwrap();
    let replace_with = args["replaceWith"].as_str().unwrap();
    let whole = args["match"] == "whole";
    let index = table
        .field_index(name)
        .ok_or_else(|| StepError::field_not_found(name))?;
    if table.fields[index].field_type != FieldType::String {
        return Err(StepError::new(
            "fieldTypeMismatch",
            format!(
                "field {name} is not a string field; field.replace@1 works only on string fields"
            ),
        )
        .at_field(name));
    }
    for row in &mut table.rows {
        if let Cell::String(text) = &row[index] {
            if whole {
                if text == find {
                    row[index] = Cell::String(replace_with.to_string());
                }
            } else {
                row[index] = Cell::String(text.replace(find, replace_with));
            }
        }
    }
    Ok(OperationOutput::new(Value::Table(table)))
}
