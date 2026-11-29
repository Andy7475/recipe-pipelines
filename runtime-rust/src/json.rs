//! The JSON form of values, run output and errors (see `conformance/README.md` and ADR 0002).

use base64::Engine;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde_json::{Map, Value as Json, json};

use crate::error::StepError;
use crate::ops::OperationOutput;
use crate::value::{Cell, Date, Failure, Field, FieldType, Table, Value};

// ---- Encoding ----

pub fn encode_field(field: &Field) -> Json {
    let mut entry = Map::new();
    entry.insert("name".into(), json!(field.name));
    let type_name = match field.field_type {
        FieldType::String => "string",
        FieldType::Integer => "integer",
        FieldType::Decimal { .. } => "decimal",
        FieldType::Boolean => "boolean",
        FieldType::Date => "date",
    };
    entry.insert("type".into(), json!(type_name));
    if let FieldType::Decimal { scale } = field.field_type {
        entry.insert("scale".into(), json!(scale));
    }
    Json::Object(entry)
}

pub fn encode_cell(cell: &Cell) -> Json {
    match cell {
        Cell::Null => Json::Null,
        Cell::String(s) | Cell::Decimal(s) => json!(s),
        Cell::Integer(i) => json!(i.to_string()),
        Cell::Boolean(b) => json!(b),
        Cell::Date(d) => json!(d.iso()),
    }
}

/// Encodes a value as a JSON object: `fields` and `rows` for a table, `bytes` for bytes.
pub fn encode_value(value: &Value) -> Map<String, Json> {
    let mut out = Map::new();
    match value {
        Value::Bytes(bytes) => {
            out.insert("bytes".into(), json!(BASE64.encode(bytes)));
        }
        Value::Table(table) => {
            out.insert(
                "fields".into(),
                table.fields.iter().map(encode_field).collect(),
            );
            let rows = table
                .rows
                .iter()
                .map(|row| row.iter().map(encode_cell).collect::<Json>())
                .collect();
            out.insert("rows".into(), rows);
        }
    }
    out
}

pub fn encode_failure(failure: &Failure, step: Option<usize>) -> Json {
    let mut out = Map::new();
    if let Some(step) = step {
        out.insert("step".into(), json!(step));
    }
    out.insert("row".into(), json!(failure.row));
    out.insert("field".into(), json!(failure.field));
    out.insert("value".into(), json!(failure.value));
    Json::Object(out)
}

pub fn encode_step_error(error: &StepError, step: Option<usize>) -> Json {
    let mut out = Map::new();
    out.insert("code".into(), json!(error.code.as_str()));
    if let Some(step) = step {
        out.insert("step".into(), json!(step));
    }
    if let Some(row) = error.row {
        out.insert("row".into(), json!(row));
    }
    if let Some(field) = &error.field {
        out.insert("field".into(), json!(field));
    }
    out.insert("message".into(), json!(error.message));
    json!({ "error": out })
}

/// The JSON form of one operation's result, as an operation case expects it.
pub fn encode_operation_result(result: &Result<OperationOutput, StepError>) -> Json {
    match result {
        Ok(output) => {
            let mut out = encode_value(&output.value);
            let failures = output
                .failures
                .iter()
                .map(|f| encode_failure(f, None))
                .collect();
            out.insert("failures".into(), failures);
            Json::Object(out)
        }
        Err(error) => encode_step_error(error, None),
    }
}

// ---- Decoding ----

/// Decodes the `input` of an operation case: `text`, `base64`, or a table.
pub fn decode_input(input: &Json) -> Result<Value, String> {
    if let Some(text) = input.get("text") {
        let text = text.as_str().ok_or("text must be a string")?;
        return Ok(Value::Bytes(text.as_bytes().to_vec()));
    }
    if let Some(encoded) = input.get("base64") {
        let encoded = encoded.as_str().ok_or("base64 must be a string")?;
        let bytes = BASE64
            .decode(encoded)
            .map_err(|e| format!("bad base64: {e}"))?;
        return Ok(Value::Bytes(bytes));
    }
    decode_table(input).map(Value::Table)
}

pub fn decode_table(json: &Json) -> Result<Table, String> {
    let fields = json["fields"]
        .as_array()
        .ok_or("fields must be an array")?
        .iter()
        .map(decode_field)
        .collect::<Result<Vec<_>, _>>()?;
    let rows = json["rows"]
        .as_array()
        .ok_or("rows must be an array")?
        .iter()
        .map(|row| {
            let cells = row.as_array().ok_or("each row must be an array")?;
            if cells.len() != fields.len() {
                return Err(format!("row {row} does not have {} values", fields.len()));
            }
            fields
                .iter()
                .zip(cells)
                .map(|(field, cell)| decode_cell(&field.field_type, cell))
                .collect::<Result<Vec<_>, _>>()
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Table { fields, rows })
}

fn decode_field(json: &Json) -> Result<Field, String> {
    let name = json["name"].as_str().ok_or("field name must be a string")?;
    let field_type = match json["type"].as_str() {
        Some("string") => FieldType::String,
        Some("integer") => FieldType::Integer,
        Some("decimal") => {
            let scale = json["scale"]
                .as_u64()
                .ok_or("decimal field needs a scale")?;
            FieldType::Decimal {
                scale: scale as u32,
            }
        }
        Some("boolean") => FieldType::Boolean,
        Some("date") => FieldType::Date,
        other => return Err(format!("unknown field type {other:?}")),
    };
    Ok(Field::new(name, field_type))
}

fn decode_cell(field_type: &FieldType, json: &Json) -> Result<Cell, String> {
    if json.is_null() {
        return Ok(Cell::Null);
    }
    let bad = || format!("{json} is not a valid {field_type:?} value");
    let text = json.as_str();
    match field_type {
        FieldType::String => Ok(Cell::String(text.ok_or_else(bad)?.to_string())),
        FieldType::Integer => {
            let text = text.ok_or_else(bad)?;
            let value: i64 = text.parse().map_err(|_| bad())?;
            if value.to_string() != text {
                return Err(bad());
            }
            Ok(Cell::Integer(value))
        }
        FieldType::Decimal { scale } => {
            let text = text.ok_or_else(bad)?;
            let digits_after_point = text.split_once('.').map_or(0, |(_, frac)| frac.len());
            if digits_after_point != *scale as usize {
                return Err(bad());
            }
            Ok(Cell::Decimal(text.to_string()))
        }
        FieldType::Boolean => json.as_bool().map(Cell::Boolean).ok_or_else(bad),
        FieldType::Date => {
            let text = text.ok_or_else(bad)?;
            let parts: Vec<u32> = text
                .split('-')
                .map(|p| p.parse().map_err(|_| bad()))
                .collect::<Result<_, _>>()?;
            match parts.as_slice() {
                [y, m, d] if text.len() == 10 => {
                    Date::new(*y, *m, *d).map(Cell::Date).ok_or_else(bad)
                }
                _ => Err(bad()),
            }
        }
    }
}
