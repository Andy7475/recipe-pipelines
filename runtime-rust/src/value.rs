//! Values that pass between steps.

/// The field type of every value in one field.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FieldType {
    String,
    Integer,
    Decimal { scale: u32 },
    Boolean,
    Date,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Field {
    pub name: String,
    pub field_type: FieldType,
}

impl Field {
    pub fn new(name: impl Into<String>, field_type: FieldType) -> Self {
        Field {
            name: name.into(),
            field_type,
        }
    }
}

/// A calendar date with no time of day and no time zone.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Date {
    pub year: u32,
    pub month: u32,
    pub day: u32,
}

impl Date {
    /// Returns the date if it exists in the calendar.
    pub fn new(year: u32, month: u32, day: u32) -> Option<Date> {
        let leap =
            (year.is_multiple_of(4) && !year.is_multiple_of(100)) || year.is_multiple_of(400);
        let days_in_month = match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 if leap => 29,
            2 => 28,
            _ => return None,
        };
        if (1..=9999).contains(&year) && (1..=days_in_month).contains(&day) {
            Some(Date { year, month, day })
        } else {
            None
        }
    }

    pub fn iso(&self) -> String {
        format!("{:04}-{:02}-{:02}", self.year, self.month, self.day)
    }
}

/// One value in a row.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Cell {
    Null,
    String(String),
    Integer(i64),
    /// A decimal in canonical text form, with exactly `scale` digits after the point.
    Decimal(String),
    Boolean(bool),
    Date(Date),
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Table {
    pub fields: Vec<Field>,
    pub rows: Vec<Vec<Cell>>,
}

impl Table {
    pub fn field_index(&self, name: &str) -> Option<usize> {
        self.fields.iter().position(|f| f.name == name)
    }
}

/// The value that passes between steps.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Value {
    Bytes(Vec<u8>),
    Table(Table),
}

/// The kind of value that passes between steps.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ValueType {
    Bytes,
    Table,
}

impl ValueType {
    /// The name used in `catalogue.json` and in messages.
    pub fn name(self) -> &'static str {
        match self {
            ValueType::Bytes => "bytes",
            ValueType::Table => "table",
        }
    }

    pub fn from_name(name: &str) -> Option<ValueType> {
        match name {
            "bytes" => Some(ValueType::Bytes),
            "table" => Some(ValueType::Table),
            _ => None,
        }
    }
}

impl Value {
    pub fn value_type(&self) -> ValueType {
        match self {
            Value::Bytes(_) => ValueType::Bytes,
            Value::Table(_) => ValueType::Table,
        }
    }
}

/// One value that a step could not convert and that became null.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failure {
    pub row: usize,
    pub field: String,
    pub value: String,
}
