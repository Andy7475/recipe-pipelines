//! Small text checks shared by several modules.

/// True when `text` is one or more ASCII digits and nothing else.
pub fn is_ascii_digits(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit())
}
