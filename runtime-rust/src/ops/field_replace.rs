//! `field.replace@1`: replaces a whole value, or every occurrence of a text in a value, in a string field.

use serde::Deserialize;
use serde_json::Value as Json;

use super::{OperationOutput, find_string_field, read_args, table_input};
use crate::error::StepError;
use crate::value::{Cell, Value};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum Match {
    Whole,
    Part,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    field: String,
    find: String,
    replace_with: String,
    #[serde(rename = "match")]
    match_kind: Match,
}

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let args: Args = read_args(args)?;
    let mut table = table_input(input);
    let index = find_string_field(&table, &args.field, "field.replace@1")?;
    for row in &mut table.rows {
        let Cell::String(text) = &row[index] else {
            continue;
        };
        let replaced = match args.match_kind {
            Match::Whole if *text == args.find => args.replace_with.clone(),
            Match::Whole => continue,
            Match::Part => text.replace(&args.find, &args.replace_with),
        };
        row[index] = Cell::String(replaced);
    }
    Ok(OperationOutput::new(Value::Table(table)))
}
