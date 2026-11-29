//! Date patterns for `field.convert@1`: a fixed subset of Unicode tokens, parsed by our own code
//! (ADR 0001). Tokens: `yyyy`, `MM`, `M`, `dd`, `d`. Every other ASCII letter is an error.
//! Any other character must appear in the value as it is.

use crate::value::Date;

#[derive(Clone, Copy, Debug, PartialEq)]
enum Part {
    /// Exactly four digits.
    Year,
    /// Two digits when `exact`, else one or two.
    Month {
        exact: bool,
    },
    Day {
        exact: bool,
    },
    Literal(char),
}

#[derive(Clone, Debug, PartialEq)]
pub struct DatePattern(Vec<Part>);

impl DatePattern {
    /// Reads a pattern. The error says what is wrong with it.
    pub fn parse(pattern: &str) -> Result<DatePattern, String> {
        let chars: Vec<char> = pattern.chars().collect();
        let mut parts = Vec::new();
        let (mut years, mut months, mut days) = (0, 0, 0);
        let mut i = 0;
        while i < chars.len() {
            let c = chars[i];
            if !c.is_ascii_alphabetic() {
                parts.push(Part::Literal(c));
                i += 1;
                continue;
            }
            let run = chars[i..].iter().take_while(|&&x| x == c).count();
            let part = match (c, run) {
                ('y', 4) => Part::Year,
                ('M', 1 | 2) => Part::Month { exact: run == 2 },
                ('d', 1 | 2) => Part::Day { exact: run == 2 },
                _ => {
                    return Err(format!(
                        "{} is not a supported date pattern part; use yyyy, MM, M, dd or d",
                        c.to_string().repeat(run)
                    ));
                }
            };
            match part {
                Part::Year => years += 1,
                Part::Month { .. } => months += 1,
                Part::Day { .. } => days += 1,
                Part::Literal(_) => {}
            }
            parts.push(part);
            i += run;
        }
        if (years, months, days) != (1, 1, 1) {
            return Err("the date pattern must have a year, a month and a day, each once".into());
        }
        Ok(DatePattern(parts))
    }

    /// Reads a date that matches the whole pattern and exists in the calendar.
    pub fn parse_date(&self, text: &str) -> Option<Date> {
        let chars: Vec<char> = text.chars().collect();
        let mut pos = 0;
        let (mut year, mut month, mut day) = (0, 0, 0);
        let digits = |pos: &mut usize, min: usize, max: usize| -> Option<u32> {
            let count = chars[*pos..]
                .iter()
                .take(max)
                .take_while(|c| c.is_ascii_digit())
                .count();
            if count < min {
                return None;
            }
            let value = chars[*pos..*pos + count]
                .iter()
                .fold(0, |n, c| n * 10 + c.to_digit(10).unwrap());
            *pos += count;
            Some(value)
        };
        for part in &self.0 {
            match *part {
                Part::Literal(c) => {
                    if chars.get(pos) != Some(&c) {
                        return None;
                    }
                    pos += 1;
                }
                Part::Year => year = digits(&mut pos, 4, 4)?,
                Part::Month { exact } => month = digits(&mut pos, if exact { 2 } else { 1 }, 2)?,
                Part::Day { exact } => day = digits(&mut pos, if exact { 2 } else { 1 }, 2)?,
            }
        }
        if pos != chars.len() {
            return None;
        }
        Date::new(year, month, day)
    }
}
