//! `field.convert@1`: converts a string field to an integer, decimal, boolean or date field.

use serde_json::Value as Json;

use super::date_pattern::DatePattern;
use super::{OperationOutput, table_input};
use crate::error::StepError;
use crate::value::{Cell, Failure, FieldType, Value};

/// What a string is converted to, with the arguments that apply to that target type.
enum Target {
    Integer,
    Decimal {
        scale: u32,
    },
    Boolean {
        trues: Vec<String>,
        falses: Vec<String>,
    },
    Date(DatePattern),
}

impl Target {
    fn from_args(args: &Json) -> Result<Target, StepError> {
        match args["to"].as_str().unwrap() {
            "integer" => Ok(Target::Integer),
            "decimal" => Ok(Target::Decimal {
                // The schema allows only whole numbers from 0 to 18. A conformance case may write one as 2.0.
                scale: args["scale"].as_f64().unwrap() as u32,
            }),
            "boolean" => {
                let list = |key: &str| -> Vec<String> {
                    args[key]
                        .as_array()
                        .unwrap()
                        .iter()
                        .map(|v| v.as_str().unwrap().to_string())
                        .collect()
                };
                let (trues, falses) = (list("trueValues"), list("falseValues"));
                if let Some(both) = trues.iter().find(|v| falses.contains(v)) {
                    return Err(StepError::argument_invalid(format!(
                        "{both:?} is in both trueValues and falseValues"
                    )));
                }
                Ok(Target::Boolean { trues, falses })
            }
            "date" => DatePattern::parse(args["dateFormat"].as_str().unwrap())
                .map(Target::Date)
                .map_err(StepError::argument_invalid),
            other => unreachable!("the argument schema allows no target type {other}"),
        }
    }

    fn field_type(&self) -> FieldType {
        match self {
            Target::Integer => FieldType::Integer,
            Target::Decimal { scale } => FieldType::Decimal { scale: *scale },
            Target::Boolean { .. } => FieldType::Boolean,
            Target::Date(_) => FieldType::Date,
        }
    }

    /// Converts one non-empty string. None is a conversion failure.
    fn convert(&self, text: &str) -> Option<Cell> {
        match self {
            Target::Integer => parse_integer(text).map(Cell::Integer),
            Target::Decimal { scale } => parse_decimal(text, *scale).map(Cell::Decimal),
            Target::Boolean { trues, falses } => {
                if trues.iter().any(|v| v == text) {
                    Some(Cell::Boolean(true))
                } else if falses.iter().any(|v| v == text) {
                    Some(Cell::Boolean(false))
                } else {
                    None
                }
            }
            Target::Date(pattern) => pattern.parse_date(text).map(Cell::Date),
        }
    }
}

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let mut table = table_input(input);
    let name = args["field"].as_str().unwrap();
    let index = table
        .field_index(name)
        .ok_or_else(|| StepError::field_not_found(name))?;
    if table.fields[index].field_type != FieldType::String {
        return Err(StepError::new(
            "fieldTypeMismatch",
            format!(
                "field {name} is not a string field; field.convert@1 converts only string fields"
            ),
        )
        .at_field(name));
    }
    let target = Target::from_args(args)?;
    let set_null_on_failure = args["onFailure"] == "setNull";
    let empty_string_fails = args["onEmptyString"] == "fail";

    let mut failures = Vec::new();
    for (row_index, row) in table.rows.iter_mut().enumerate() {
        let row_number = row_index + 1;
        let text = match &row[index] {
            Cell::Null => continue,
            Cell::String(text) => text.clone(),
            _ => unreachable!("a string field holds only strings and null"),
        };
        let converted = if text.is_empty() {
            if empty_string_fails {
                None
            } else {
                Some(Cell::Null)
            }
        } else {
            target.convert(&text)
        };
        row[index] = match converted {
            Some(cell) => cell,
            None if set_null_on_failure => {
                failures.push(Failure {
                    row: row_number,
                    field: name.to_string(),
                    value: text,
                });
                Cell::Null
            }
            None => {
                return Err(StepError::new(
                    "conversionFailure",
                    format!("row {row_number}: {text:?} in field {name} cannot be converted"),
                )
                .at_row(row_number)
                .at_field(name));
            }
        };
    }
    table.fields[index].field_type = target.field_type();
    Ok(OperationOutput {
        value: Value::Table(table),
        failures,
    })
}

fn all_digits(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit())
}

/// `-?[0-9]+`, in the 64-bit signed range.
fn parse_integer(text: &str) -> Option<i64> {
    if !all_digits(text.strip_prefix('-').unwrap_or(text)) {
        return None;
    }
    text.parse().ok()
}

/// `-?[0-9]+(\.[0-9]+)?` with at most `scale` digits after the point, in canonical form.
fn parse_decimal(text: &str, scale: u32) -> Option<String> {
    let scale = scale as usize;
    let (negative, unsigned) = match text.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, text),
    };
    let (whole, fraction) = match unsigned.split_once('.') {
        Some((whole, fraction)) => (whole, fraction),
        None => (unsigned, ""),
    };
    if !all_digits(whole)
        || (unsigned.contains('.') && !all_digits(fraction))
        || fraction.len() > scale
    {
        return None;
    }
    let whole = whole.trim_start_matches('0');
    let whole = if whole.is_empty() { "0" } else { whole };
    let fraction = format!("{fraction:0<scale$}");
    let zero = whole == "0" && fraction.bytes().all(|b| b == b'0');
    let sign = if negative && !zero { "-" } else { "" };
    Some(if scale == 0 {
        format!("{sign}{whole}")
    } else {
        format!("{sign}{whole}.{fraction}")
    })
}
