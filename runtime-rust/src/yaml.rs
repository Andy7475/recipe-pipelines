//! Reading recipe files with our own rules for values (ADR 0003), on top of yaml-rust2's events.
//!
//! - A quoted value is a string.
//! - An unquoted value is null (`null`, `~` or nothing), a boolean (`true`, `false`), an integer
//!   (`0` or `-?[1-9][0-9]*` with absolute value at most 2^53 - 1), or else a string.
//! - Tags, anchors, aliases, keys that are not text, duplicate keys, more than one document, and
//!   characters that YAML does not allow in a file are errors.

use std::str::Chars;

use serde_json::{Map, Value as Json};
use yaml_rust2::parser::{Event, Parser, Tag};
use yaml_rust2::scanner::TScalarStyle;

/// The largest integer that a JavaScript number holds exactly. Larger ones are read as strings.
const MAX_INTEGER: i64 = (1 << 53) - 1;

/// Reads YAML (or JSON) text into a JSON value. The error says what is wrong.
pub fn read_yaml(text: &str) -> Result<Json, String> {
    let text = text.strip_prefix('\u{FEFF}').unwrap_or(text);
    if let Some(c) = text.chars().find(|&c| !is_printable(c)) {
        return Err(format!(
            "the file contains the character U+{:04X}, which YAML does not allow; write it as an escape in a double-quoted string",
            c as u32
        ));
    }
    let mut reader = Reader {
        parser: Parser::new_from_str(text),
    };
    reader.expect(Event::StreamStart)?;
    let value = match reader.next()? {
        Event::DocumentStart => {
            let first = reader.next()?;
            let value = reader.node(first)?;
            reader.expect(Event::DocumentEnd)?;
            value
        }
        Event::StreamEnd => return Err("the file is empty".into()),
        other => return Err(format!("unexpected YAML event {other:?}")),
    };
    match reader.next()? {
        Event::StreamEnd => Ok(value),
        _ => Err("the file holds more than one YAML document".into()),
    }
}

/// The characters YAML 1.2 allows in a file (`c-printable`).
fn is_printable(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\r' | '\u{20}'..='\u{7E}' | '\u{85}' | '\u{A0}'..='\u{D7FF}' | '\u{E000}'..='\u{FFFD}')
        || c >= '\u{10000}'
}

/// The value of an unquoted scalar.
fn plain(text: &str) -> Json {
    match text {
        "" | "~" | "null" => Json::Null,
        "true" => Json::Bool(true),
        "false" => Json::Bool(false),
        _ if is_canonical_integer(text) => match text.parse::<i64>() {
            Ok(n) if n.abs() <= MAX_INTEGER => Json::from(n),
            _ => Json::String(text.to_string()),
        },
        _ => Json::String(text.to_string()),
    }
}

/// `0` or `-?[1-9][0-9]*`: no sign other than `-`, no leading zeros, no `-0`.
fn is_canonical_integer(text: &str) -> bool {
    let digits = text.strip_prefix('-').unwrap_or(text);
    text == "0"
        || (!digits.is_empty()
            && !digits.starts_with('0')
            && digits.bytes().all(|b| b.is_ascii_digit()))
}

struct Reader<'a> {
    parser: Parser<Chars<'a>>,
}

impl Reader<'_> {
    fn next(&mut self) -> Result<Event, String> {
        self.parser
            .next_token()
            .map(|(event, _)| event)
            .map_err(|e| format!("the file is not valid YAML: {e}"))
    }

    fn expect(&mut self, wanted: Event) -> Result<(), String> {
        let event = self.next()?;
        if event == wanted {
            Ok(())
        } else {
            Err(format!("unexpected YAML event {event:?}"))
        }
    }

    fn node(&mut self, event: Event) -> Result<Json, String> {
        match event {
            Event::Scalar(text, style, anchor, tag) => {
                no_anchor_or_tag(anchor, &tag)?;
                Ok(if style == TScalarStyle::Plain {
                    plain(&text)
                } else {
                    Json::String(text)
                })
            }
            Event::SequenceStart(anchor, tag) => {
                no_anchor_or_tag(anchor, &tag)?;
                let mut items = Vec::new();
                loop {
                    match self.next()? {
                        Event::SequenceEnd => return Ok(Json::Array(items)),
                        event => items.push(self.node(event)?),
                    }
                }
            }
            Event::MappingStart(anchor, tag) => {
                no_anchor_or_tag(anchor, &tag)?;
                let mut map = Map::new();
                loop {
                    let key = match self.next()? {
                        Event::MappingEnd => return Ok(Json::Object(map)),
                        Event::Scalar(key, _, anchor, tag) => {
                            no_anchor_or_tag(anchor, &tag)?;
                            key
                        }
                        _ => return Err("a key must be text, not a list or a mapping".into()),
                    };
                    let event = self.next()?;
                    let value = self.node(event)?;
                    if map.insert(key.clone(), value).is_some() {
                        return Err(format!("the key {key} appears twice"));
                    }
                }
            }
            Event::Alias(_) => Err("YAML aliases are not allowed in a recipe file".into()),
            other => Err(format!("unexpected YAML event {other:?}")),
        }
    }
}

fn no_anchor_or_tag(anchor: usize, tag: &Option<Tag>) -> Result<(), String> {
    if anchor != 0 {
        return Err("YAML anchors are not allowed in a recipe file".into());
    }
    if let Some(tag) = tag {
        return Err(format!(
            "YAML tags are not allowed in a recipe file (found {tag:?})"
        ));
    }
    Ok(())
}
