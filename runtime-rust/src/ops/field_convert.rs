//! `field.convert@1`: converts a string field to an integer, decimal, boolean or date field.

use serde::{Deserialize, Deserializer};
use serde_json::Value as Json;

use super::date_pattern::DatePattern;
use super::{OperationOutput, find_string_field, read_args, table_input};
use crate::error::{ErrorCode, StepError};
use crate::text::is_ascii_digits;
use crate::value::{Cell, Failure, FieldType, Value};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
enum To {
    Integer,
    Decimal,
    Boolean,
    Date,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
enum OnFailure {
    Stop,
    SetNull,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
enum OnEmptyString {
    SetNull,
    Fail,
}

/// The argument schema decides which of the optional arguments are present for each target type.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    field: String,
    to: To,
    #[serde(default, deserialize_with = "whole_number")]
    scale: Option<u32>,
    date_format: Option<String>,
    true_values: Option<Vec<String>>,
    false_values: Option<Vec<String>>,
    on_failure: OnFailure,
    on_empty_string: OnEmptyString,
}

/// The schema allows a whole number written as 2.0 (JSON Schema counts it as an integer).
fn whole_number<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<u32>, D::Error> {
    let number = f64::deserialize(deserializer)?;
    if number.fract() == 0.0 && (0.0..=u32::MAX as f64).contains(&number) {
        Ok(Some(number as u32))
    } else {
        Err(serde::de::Error::custom(format!(
            "{number} is not a whole number"
        )))
    }
}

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
    fn from_args(args: &Args) -> Result<Target, StepError> {
        let missing = || StepError::argument_invalid("an argument for the target type is missing");
        match args.to {
            To::Integer => Ok(Target::Integer),
            To::Decimal => Ok(Target::Decimal {
                scale: args.scale.ok_or_else(missing)?,
            }),
            To::Boolean => {
                let trues = args.true_values.clone().ok_or_else(missing)?;
                let falses = args.false_values.clone().ok_or_else(missing)?;
                if let Some(both) = trues.iter().find(|v| falses.contains(v)) {
                    return Err(StepError::argument_invalid(format!(
                        "{both:?} is in both trueValues and falseValues"
                    )));
                }
                Ok(Target::Boolean { trues, falses })
            }
            To::Date => DatePattern::parse(args.date_format.as_deref().ok_or_else(missing)?)
                .map(Target::Date)
                .map_err(StepError::argument_invalid),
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
    let args: Args = read_args(args)?;
    let mut table = table_input(input);
    let name = args.field.as_str();
    let index = find_string_field(&table, name, "field.convert@1")?;
    let target = Target::from_args(&args)?;

    let mut failures = Vec::new();
    for (row_index, row) in table.rows.iter_mut().enumerate() {
        let row_number = row_index + 1;
        let text = match &row[index] {
            Cell::Null => continue,
            Cell::String(text) => text.clone(),
            _ => unreachable!("a string field holds only strings and null"),
        };
        let converted = if !text.is_empty() {
            target.convert(&text)
        } else if args.on_empty_string == OnEmptyString::Fail {
            None
        } else {
            Some(Cell::Null)
        };
        row[index] = match converted {
            Some(cell) => cell,
            None if args.on_failure == OnFailure::SetNull => {
                failures.push(Failure {
                    row: row_number,
                    field: name.to_string(),
                    value: text,
                });
                Cell::Null
            }
            None => {
                return Err(StepError::new(
                    ErrorCode::ConversionFailure,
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

/// `-?[0-9]+`, in the 64-bit signed range.
fn parse_integer(text: &str) -> Option<i64> {
    if !is_ascii_digits(text.strip_prefix('-').unwrap_or(text)) {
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
    let (whole, fraction) = unsigned.split_once('.').unwrap_or((unsigned, ""));
    if !is_ascii_digits(whole)
        || (unsigned.contains('.') && !is_ascii_digits(fraction))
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
