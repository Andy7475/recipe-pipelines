//! `csv.read@1`: reads CSV text into a table of string fields.
//!
//! RFC 4180 quoting, UTF-8 only, a leading byte order mark removed, rows ending in `\n` or `\r\n`.
//! No types are inferred: every field is a string and an empty cell is the empty string.

use std::collections::HashSet;

use serde::Deserialize;
use serde_json::Value as Json;

use super::{OperationOutput, read_args};
use crate::error::{ErrorCode, StepError};
use crate::value::{Cell, Field, FieldType, Table, Value};

const BYTE_ORDER_MARK: &[u8] = b"\xEF\xBB\xBF";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    delimiter: char,
    header_row: bool,
}

pub fn run(args: &Json, input: Value) -> Result<OperationOutput, StepError> {
    let Args {
        delimiter,
        header_row,
    } = read_args(args)?;
    let Value::Bytes(bytes) = input else {
        unreachable!("input type is checked before run")
    };

    let bytes = bytes.strip_prefix(BYTE_ORDER_MARK).unwrap_or(&bytes);
    let text = std::str::from_utf8(bytes).map_err(|e| {
        StepError::new(
            ErrorCode::CsvInvalidUtf8,
            format!("the input is not valid UTF-8: {e}"),
        )
    })?;

    // Row numbers count data rows from 1. With a header row, the header is row 0.
    let row_number = |record: usize| if header_row { record } else { record + 1 };
    let records = parse_records(text, delimiter).map_err(|record| {
        StepError::new(ErrorCode::CsvQuote, "a double quote is in the wrong place")
            .at_row(row_number(record))
    })?;

    let mut records = records.into_iter();
    let names: Vec<String> = if header_row {
        let header = records.next().ok_or_else(|| {
            StepError::new(ErrorCode::CsvHeaderInvalid, "the input has no header row")
        })?;
        let mut seen = HashSet::new();
        for name in &header {
            if name.is_empty() {
                return Err(StepError::new(
                    ErrorCode::CsvHeaderInvalid,
                    "a header name is empty",
                ));
            }
            if !seen.insert(name.as_str()) {
                return Err(StepError::new(
                    ErrorCode::CsvHeaderInvalid,
                    format!("the header name {name} appears twice"),
                ));
            }
        }
        header
    } else {
        Vec::new()
    };

    let mut rows: Vec<Vec<Cell>> = Vec::new();
    let mut width = if header_row { Some(names.len()) } else { None };
    for record in records {
        let expected = *width.get_or_insert(record.len());
        if record.len() != expected {
            let row = rows.len() + 1;
            return Err(StepError::new(
                ErrorCode::CsvRowLength,
                format!(
                    "row {row} has {} values, but the table has {expected} fields",
                    record.len()
                ),
            )
            .at_row(row));
        }
        rows.push(record.into_iter().map(Cell::String).collect());
    }

    let names = if header_row {
        names
    } else {
        (1..=width.unwrap_or(0))
            .map(|i| format!("field_{i}"))
            .collect()
    };
    let fields = names
        .into_iter()
        .map(|name| Field::new(name, FieldType::String))
        .collect();
    Ok(OperationOutput::new(Value::Table(Table { fields, rows })))
}

#[derive(PartialEq)]
enum State {
    /// At the start of a value.
    Start,
    /// Inside a value that has no quotes.
    Unquoted,
    /// Inside a quoted value.
    Quoted,
    /// Just after a double quote inside a quoted value.
    AfterQuote,
}

/// Splits CSV text into records of values. On a quoting error, returns the 0-based record index.
fn parse_records(text: &str, delimiter: char) -> Result<Vec<Vec<String>>, usize> {
    let mut records: Vec<Vec<String>> = Vec::new();
    let mut record: Vec<String> = Vec::new();
    let mut value = String::new();
    let mut state = State::Start;
    let mut chars = text.chars().peekable();

    while let Some(c) = chars.next() {
        let line_end = c == '\n' || (c == '\r' && chars.peek() == Some(&'\n'));
        match state {
            State::Quoted => {
                if c == '"' {
                    state = State::AfterQuote;
                } else {
                    value.push(c);
                }
                continue;
            }
            State::AfterQuote if c == '"' => {
                value.push('"');
                state = State::Quoted;
                continue;
            }
            State::AfterQuote if c != delimiter && !line_end => return Err(records.len()),
            State::Unquoted if c == '"' => return Err(records.len()),
            State::Start if c == '"' => {
                state = State::Quoted;
                continue;
            }
            _ => {}
        }
        if c == delimiter {
            record.push(std::mem::take(&mut value));
            state = State::Start;
        } else if line_end {
            if c == '\r' {
                chars.next();
            }
            record.push(std::mem::take(&mut value));
            records.push(std::mem::take(&mut record));
            state = State::Start;
        } else {
            value.push(c);
            state = State::Unquoted;
        }
    }

    match state {
        State::Quoted => return Err(records.len()),
        // Nothing after the last line end: no further record.
        State::Start if record.is_empty() => {}
        _ => {
            record.push(value);
            records.push(record);
        }
    }
    Ok(records)
}
