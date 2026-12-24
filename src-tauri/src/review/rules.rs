use super::secrets::mask;
use serde::Deserialize;
use std::{
    fs,
    path::{Path, PathBuf},
};

const FILE_LIMIT: u64 = 200_000;
const CODE_LIMIT: usize = 12;

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RuleSource {
    File { path: PathBuf },
    Text { text: String },
}

#[derive(Clone, Debug, Deserialize)]
pub struct RuleInput {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub files: String,
    pub source: RuleSource,
}

#[derive(Debug, PartialEq)]
pub(crate) struct RuleSet {
    pub name: String,
    pub files: String,
    pub text: String,
    pub codes: Vec<String>,
}

fn read_file(path: &Path) -> Result<String, String> {
    let name = path.file_name().unwrap_or(path.as_os_str()).to_string_lossy();
    let known = path.extension().is_some_and(|end| ["md", "mdc", "txt"].iter().any(|kind| end.eq_ignore_ascii_case(kind)));
    let details = fs::metadata(path).ok().filter(|details| path.is_absolute() && details.is_file());
    let Some(details) = details else { return Err(app_error!("review.error.ruleMissing", name = name)) };
    if !known {
        return Err(app_error!("review.error.ruleType", name = name));
    }
    if details.len() > FILE_LIMIT {
        return Err(app_error!("review.error.ruleTooLarge", name = name));
    }
    let bytes = fs::read(path).map_err(|_| app_error!("review.error.ruleMissing", name = name))?;
    let text = String::from_utf8(bytes).map_err(|_| app_error!("review.error.ruleEncoding", name = name))?;
    if text.trim().is_empty() {
        return Err(app_error!("review.error.ruleEmpty", name = name));
    }
    Ok(text)
}

fn heading_code(line: &str) -> Option<&str> {
    let title = line.trim_start_matches('#');
    let code = title.split_whitespace().next()?.trim_end_matches(['.', ':', ')']);
    let valid = line.starts_with('#')
        && title.starts_with([' ', '\t'])
        && code.len() <= CODE_LIMIT
        && code.starts_with(|first: char| first.is_ascii_uppercase())
        && code.contains(|char: char| char.is_ascii_digit())
        && code.chars().all(|char| char.is_ascii_uppercase() || char.is_ascii_digit() || "-_.".contains(char));
    valid.then_some(code)
}

fn heading_codes(text: &str) -> Vec<String> {
    let mut fenced = false;
    let mut codes: Vec<String> = Vec::new();
    for line in text.lines() {
        if line.trim_start().starts_with("```") {
            fenced = !fenced;
        } else if let Some(code) = heading_code(line).filter(|code| !fenced && !codes.iter().any(|known| known == code)) {
            codes.push(code.to_owned());
        }
    }
    codes
}

pub(crate) fn read(input: &RuleInput) -> Result<RuleSet, String> {
    let (text, codes) = match &input.source {
        RuleSource::File { path } => {
            let text = read_file(path)?;
            let codes = heading_codes(&text);
            (text, codes)
        }
        RuleSource::Text { text } => {
            let lines: Vec<&str> = text.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
            let numbered = lines.iter().enumerate().map(|(index, line)| format!("{}. {line}", index + 1));
            (numbered.collect::<Vec<_>>().join("\n"), (1..=lines.len()).map(|code| code.to_string()).collect())
        }
    };
    Ok(RuleSet { name: input.name.clone(), files: input.files.clone(), text: mask(&text).0, codes })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn input(source: RuleSource) -> RuleInput {
        RuleInput { id: "1".into(), name: "Team rules".into(), files: "*.tsx".into(), source }
    }

    #[test]
    fn typed_rules_are_numbered_so_a_finding_can_point_at_one() {
        let set = read(&input(RuleSource::Text { text: "No inline styles.\n\n  Skip R16.  \n".into() })).unwrap();
        assert_eq!(set.text, "1. No inline styles.\n2. Skip R16.");
        assert_eq!(set.codes, ["1", "2"]);
        assert_eq!((set.name.as_str(), set.files.as_str()), ("Team rules", "*.tsx"));
    }

    #[test]
    fn a_rule_file_gives_its_text_and_the_codes_of_its_headings() {
        let dir = std::env::temp_dir().join(format!("forktail-rules-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = |name: &str, body: &[u8]| {
            fs::write(dir.join(name), body).unwrap();
            read(&input(RuleSource::File { path: dir.join(name) }))
        };
        let key = ["ghp_", "abcdefghijklmnopqrstuvwxyz0123456789"].concat();
        let body = format!(
            "# Rules\n## R1. Types\ntext R9\n### R12: Names\n## FE-03 Forms\n## API\n```sh\n# R77 a comment\n```\ntoken {key}\n"
        );
        let set = file("RULES.md", body.as_bytes()).unwrap();
        assert_eq!(set.codes, ["R1", "R12", "FE-03"]);
        assert!(set.text.contains("## R1. Types") && set.text.contains("[masked]") && !set.text.contains(&key));
        assert!(file("rules.mdc", b"text").is_ok() && file("RULES.TXT", b"text").is_ok());
        let named = |key: &str| format!("\"{key}\"");
        for (name, body, error) in [
            ("rules.json", b"{}".to_vec(), "review.error.ruleType"),
            ("large.md", vec![b'a'; 200_001], "review.error.ruleTooLarge"),
            ("image.md", vec![0xff, 0xfe, 0x00], "review.error.ruleEncoding"),
            ("empty.md", b" \n".to_vec(), "review.error.ruleEmpty"),
        ] {
            let message = file(name, &body).unwrap_err();
            assert!(message.contains(&named(error)) && message.contains(name), "{message}");
        }
        let gone = read(&input(RuleSource::File { path: dir.join("gone.md") })).unwrap_err();
        assert!(gone.contains(&named("review.error.ruleMissing")) && gone.contains("gone.md"), "{gone}");
        let relative = read(&input(RuleSource::File { path: "RULES.md".into() })).unwrap_err();
        assert!(relative.contains(&named("review.error.ruleMissing")), "{relative}");
        fs::remove_dir_all(&dir).unwrap();
    }
}
